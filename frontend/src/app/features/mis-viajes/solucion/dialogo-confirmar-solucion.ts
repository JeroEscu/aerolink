import { HttpErrorResponse } from '@angular/common/http';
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
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Aviso } from '../../../compartido/aviso/aviso';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import { ResultadoSolucion, SolucionEnvio } from '../../../core/modelos/fuerza-mayor';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { ErrorCampo, ResumenSolucion } from './reglas-solucion';

export interface DatosDialogoConfirmarSolucion {
  idReserva: string;
  codigoReserva: string;
  /** Las soluciones completas de todos los viajeros, en el orden en que se envían */
  soluciones: SolucionEnvio[];
  resumen: ResumenSolucion;
  /** «Débito •••• 4417» */
  tarjeta: string;
}

/** Un rechazo del backend que la página sabe mostrar (400, 404 o 409). */
export interface RechazoSolucion {
  estado: number;
  /** Código de la API: `VALIDACION`, `CUPO_INSUFICIENTE`, `PLAZO_VENCIDO`, … */
  codigo: string | null;
  mensaje: string;
  errores: ErrorCampo[];
}

export type ResultadoDialogoSolucion =
  | { tipo: 'confirmada'; resultado: ResultadoSolucion }
  | { tipo: 'rechazada'; rechazo: RechazoSolucion };

/** `a, b y c` */
function unir(partes: string[]): string {
  return partes.length <= 1
    ? (partes[0] ?? '')
    : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

/**
 * Confirmación final de la solución (clarificación 5): repite lo elegido y avisa «No podrás cambiarla
 * después». Hace el envío: «Confirmar» pasa a «Confirmando…», se deshabilita y nada cierra el
 * diálogo mientras procesa (ni Esc ni el velo; acción sin vuelta atrás, DESIGN §9). Cierra con
 * `confirmada` o, ante un rechazo del backend (400, 404 o 409), con `rechazada`, y la página marca
 * lo que corresponde. Un error de red u otro se muestra dentro y el diálogo sigue abierto.
 */
@Component({
  selector: 'app-dialogo-confirmar-solucion',
  imports: [
    Aviso,
    MatButton,
    MatDialogActions,
    MatDialogContent,
    MatDialogTitle,
    MatIcon,
    MatProgressSpinner,
  ],
  templateUrl: './dialogo-confirmar-solucion.html',
  styleUrl: './dialogo-confirmar-solucion.scss',
})
export class DialogoConfirmarSolucion implements OnInit {
  protected readonly datos = inject<DatosDialogoConfirmarSolucion>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<DialogoConfirmarSolucion, ResultadoDialogoSolucion>>(MatDialogRef);
  private readonly api = inject(ReservasApiService);
  private readonly destruir = inject(DestroyRef);

  protected readonly procesando = signal(false);
  protected readonly error = signal<string | null>(null);

  /** «2 reprogramados, 1 reubicado y 1 reembolsado» */
  protected readonly desglose = computed(() => {
    const r = this.datos.resumen;
    return unir(
      [
        r.reprogramados > 0 ? plural(r.reprogramados, 'reprogramado', 'reprogramados') : '',
        r.reubicados > 0 ? plural(r.reubicados, 'reubicado', 'reubicados') : '',
        r.reintegrados > 0 ? plural(r.reintegrados, 'reembolsado', 'reembolsados') : '',
      ].filter((p) => p !== ''),
    );
  });
  protected readonly total = computed(() => pesosDeCadena(this.datos.resumen.totalReintegrado));
  protected readonly viajeros = computed(() =>
    plural(this.datos.resumen.total, 'viajero', 'viajeros'),
  );

  ngOnInit(): void {
    this.ref.disableClose = true;
    this.ref
      .backdropClick()
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe(() => this.volver());
  }

  protected volver(): void {
    // «Volver» sigue enfocable (disabledInteractive) mientras procesa, pero no cierra.
    if (!this.procesando()) {
      this.ref.close();
    }
  }

  protected async confirmar(): Promise<void> {
    if (this.procesando()) {
      return;
    }
    this.procesando.set(true);
    this.error.set(null);
    try {
      const resultado = await this.api.confirmarSolucion(
        this.datos.idReserva,
        this.datos.soluciones,
      );
      this.ref.close({ tipo: 'confirmada', resultado });
    } catch (err) {
      if (err instanceof HttpErrorResponse && [400, 404, 409].includes(err.status)) {
        this.ref.close({
          tipo: 'rechazada',
          rechazo: {
            estado: err.status,
            codigo: codigoDeError(err),
            mensaje: mensajeDeError(err),
            errores: erroresDeCampo(err),
          },
        });
        return;
      }
      this.error.set(mensajeDeError(err));
      this.procesando.set(false);
    }
  }
}
