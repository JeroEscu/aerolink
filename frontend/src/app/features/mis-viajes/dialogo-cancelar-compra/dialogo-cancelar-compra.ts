import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Aviso } from '../../../compartido/aviso/aviso';
import { codigoDeError, mensajeDeError } from '../../../core/errores/error-api';
import { datoTarjeta, pesosDeCadena } from '../../../core/modelos/billetera';
import { CompraCancelada } from '../../../core/modelos/compra';
import { AvisoMisViajes, Reserva } from '../../../core/modelos/reserva';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';

/** Desde la lista llega solo el `id`; desde el detalle, la compra ya cargada (no se vuelve a pedir). */
export type DatosCancelarCompra = { id: string } | Reserva;

export type ResultadoCancelarCompra =
  | { tipo: 'cancelada'; respuesta: CompraCancelada }
  /** `COMPRA_NO_CANCELABLE`: el mensaje del servidor trae el motivo (plazo cerrado o ya cancelada). */
  | { tipo: 'no-cancelable'; mensaje: string };

const TITULO_NO_CANCELABLE = 'No puedes cancelar esta compra.';
const MENSAJE_SIN_VISTA_PREVIA = 'Esta compra ya no se puede cancelar.';

/** Aviso de éxito de `HU18-V2`; lo comparten la lista y el detalle. */
export function avisoDeCompraCancelada(r: CompraCancelada): AvisoMisViajes {
  return {
    titulo: `Compra ${r.compra.codigo} cancelada.`,
    texto:
      `Reintegramos ${pesosDeCadena(r.reintegro.monto)} a ${datoTarjeta(r.reintegro.tarjeta)} ` +
      'y enviamos la confirmación a tu correo. La compra pasó a tu historial como «Cancelada».',
  };
}

/**
 * Confirmación de cancelar una compra (`HU18-V1`). Con solo el `id` pide el detalle y muestra la
 * carga; con la compra ya cargada la usa tal cual. Si `cancelacionCompra.cancelable` es falso,
 * muestra el motivo con un solo botón «Entendido» (cierra con `no-cancelable`). «Cancelar compra»
 * queda deshabilitado mientras procesa (`AP3-V2`). `COMPRA_NO_CANCELABLE` cierra con `no-cancelable`;
 * cualquier otro error (también el de red) se muestra dentro y el diálogo sigue abierto. Cerrar sin
 * confirmar (Volver o el velo) cierra con `undefined` y no llama a la API. Escape no cierra (acción
 * sin vuelta atrás, DESIGN §9) y mientras procesa nada cierra (ni Volver ni el velo).
 */
@Component({
  selector: 'app-dialogo-cancelar-compra',
  imports: [
    Aviso,
    MatButton,
    MatDialogActions,
    MatDialogContent,
    MatDialogTitle,
    MatIcon,
    MatProgressBar,
    MatProgressSpinner,
  ],
  templateUrl: './dialogo-cancelar-compra.html',
  styleUrl: './dialogo-cancelar-compra.scss',
})
export class DialogoCancelarCompra implements OnInit {
  private readonly datos = inject<DatosCancelarCompra>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<DialogoCancelarCompra, ResultadoCancelarCompra>>(MatDialogRef);
  private readonly api = inject(ReservasApiService);
  private readonly destruir = inject(DestroyRef);

  protected readonly compra = signal<Reserva | null>(null);
  protected readonly cargando = signal(false);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly procesando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly vista = computed(() => this.compra()?.cancelacionCompra ?? null);
  protected readonly reintegro = computed(() => this.vista()?.reintegroPrevisto ?? null);
  /** Hay datos pero no se puede cancelar (o ya no hay vista previa): solo se informa. */
  protected readonly noCancelable = computed(
    () => this.compra() !== null && this.reintegro() === null,
  );
  protected readonly motivo = computed(
    () => this.vista()?.motivoNoCancelable ?? MENSAJE_SIN_VISTA_PREVIA,
  );
  protected readonly monto = computed(() => pesosDeCadena(this.reintegro()?.monto ?? '0'));
  protected readonly tarjeta = computed(() => {
    const r = this.reintegro();
    return r === null ? '' : datoTarjeta(r.tarjeta);
  });

  ngOnInit(): void {
    // Acción sin vuelta atrás (DESIGN §9): Esc no cierra. El velo cierra solo si no está procesando.
    this.ref.disableClose = true;
    this.ref
      .backdropClick()
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe(() => {
        if (!this.procesando()) {
          this.ref.close();
        }
      });
    if ('cancelacionCompra' in this.datos) {
      this.compra.set(this.datos);
    } else {
      void this.cargar();
    }
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);
    try {
      this.compra.set(await this.api.detalle((this.datos as { id: string }).id));
    } catch (err) {
      this.errorCarga.set(mensajeDeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  protected volver(): void {
    // «Volver» sigue enfocable (disabledInteractive) mientras procesa, pero no cierra.
    if (!this.procesando()) {
      this.ref.close();
    }
  }

  protected entendido(): void {
    // El motivo del servidor no trae el título; el mensaje suelto de la lista sí lo lleva.
    this.ref.close({ tipo: 'no-cancelable', mensaje: `${TITULO_NO_CANCELABLE} ${this.motivo()}` });
  }

  protected async confirmar(): Promise<void> {
    const compra = this.compra();
    if (this.procesando() || compra === null) {
      return;
    }
    this.procesando.set(true);
    this.error.set(null);
    try {
      const respuesta = await this.api.cancelarCompra(compra.id);
      this.ref.close({ tipo: 'cancelada', respuesta });
    } catch (err) {
      if (codigoDeError(err) === 'COMPRA_NO_CANCELABLE') {
        this.ref.close({ tipo: 'no-cancelable', mensaje: mensajeDeError(err) });
        return;
      }
      this.error.set(mensajeDeError(err));
      this.procesando.set(false);
    }
  }
}
