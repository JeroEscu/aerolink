import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Aviso, TipoAviso } from '../../../compartido/aviso/aviso';
import { CampoTexto } from '../../../compartido/campo-texto/campo-texto';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { codigoDeError, mensajeDeError } from '../../../core/errores/error-api';
import { enfocarPrimerInvalido } from '../../../core/formularios/foco';
import { FlujoCheckin } from '../flujo-check-in/flujo-check-in';
import {
  codigoReservaValido,
  documentoCheckinValido,
  normalizarCodigoReserva,
  normalizarDocumentoCheckin,
} from '../validadores-check-in';

export const TITULO_FALTAN_DATOS = 'Faltan datos.';
export const MENSAJE_FALTAN_DATOS =
  'Ingresa el código de reserva y el número de documento para continuar.';

interface AvisoFormulario {
  tipo: TipoAviso;
  titulo: string | null;
  texto: string;
}

/**
 * Check-in rápido, en `/check-in`, con o sin sesión: código de reserva
 * y documento de cualquiera de los viajeros. Al encontrar la reserva, el formulario se reemplaza por
 * el flujo de dos pasos sin cambiar de ruta. «Volver» (salvo en el paso 2) y un token vencido vuelven aquí.
 * El estado del check-in vive solo en esta página (en memoria; nunca en `localStorage`).
 */
@Component({
  selector: 'app-check-in-rapido',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatIcon,
    MatProgressSpinner,
    Aviso,
    CampoTexto,
    FlujoCheckin,
  ],
  providers: [EstadoCheckin],
  templateUrl: './check-in-rapido.html',
  styleUrl: './check-in-rapido.scss',
})
export class CheckInRapido {
  private readonly api = inject(CheckInApiService);
  private readonly injector = inject(Injector);
  protected readonly estado = inject(EstadoCheckin);
  private readonly formulario = viewChild<ElementRef<HTMLFormElement>>('formulario');

  protected readonly form = new FormGroup({
    codigoReserva: new FormControl('', { nonNullable: true, validators: [codigoReservaValido] }),
    documento: new FormControl('', { nonNullable: true, validators: [documentoCheckinValido] }),
  });
  protected readonly enviando = signal(false);
  protected readonly aviso = signal<AvisoFormulario | null>(null);

  protected async continuar(evento: Event): Promise<void> {
    evento.preventDefault();
    if (this.enviando()) {
      return;
    }
    this.form.markAllAsTouched();
    this.aviso.set(null);
    if (this.form.invalid) {
      const { codigoReserva, documento } = this.form.controls;
      if (codigoReserva.value.trim() === '' && documento.value.trim() === '') {
        this.aviso.set({ tipo: 'error', titulo: TITULO_FALTAN_DATOS, texto: MENSAJE_FALTAN_DATOS });
      }
      const el = this.formulario()?.nativeElement;
      if (el) {
        enfocarPrimerInvalido(el);
      }
      return;
    }
    this.enviando.set(true);
    this.estado.avisoVencido.set(null);
    try {
      const resumen = await this.api.buscar({
        codigoReserva: normalizarCodigoReserva(this.form.controls.codigoReserva.value),
        documento: normalizarDocumentoCheckin(this.form.controls.documento.value),
      });
      this.estado.abrir(resumen);
    } catch (err) {
      this.aviso.set(this.avisoDeError(err));
    } finally {
      this.enviando.set(false);
    }
  }

  /** «Volver»: del paso 2 al paso 1 de la misma reserva; en cualquier otro caso, al formulario vacío. */
  protected volver(): void {
    if (this.estado.resumen() !== null && this.estado.paso() === 2) {
      this.estado.volverAlPaso1();
      return;
    }
    this.volverAlFormulario();
  }

  private volverAlFormulario(): void {
    this.estado.reiniciar();
    this.form.reset();
    this.aviso.set(null);
    // El flujo desaparece con el botón que tenía el foco: se lleva al primer campo.
    afterNextRender(() => document.getElementById('check-in-codigo')?.focus(), {
      injector: this.injector,
    });
  }

  /** Cada error del servidor, con el aviso que le corresponde; el 429 lleva su título. */
  private avisoDeError(err: unknown): AvisoFormulario {
    const mensaje = mensajeDeError(err);
    if (err instanceof HttpErrorResponse && err.status === 429) {
      return { tipo: 'error', titulo: 'Demasiados intentos.', texto: mensaje };
    }
    if (codigoDeError(err) === 'RESERVA_SIN_PAGAR') {
      return { tipo: 'aviso', titulo: null, texto: mensaje };
    }
    return { tipo: 'error', titulo: null, texto: mensaje };
  }
}
