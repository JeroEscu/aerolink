import { Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { Aviso } from '../../../compartido/aviso/aviso';
import { codigoDeError, mensajeDeError } from '../../../core/errores/error-api';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import { Reserva, TEXTO_CLASE } from '../../../core/modelos/reserva';
import { ClaseVuelo } from '../../../core/modelos/vuelo';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';

/** Lo que el diálogo necesita de la reserva; lo cumplen la fila de la lista y el detalle. */
export interface DatosCancelarReserva {
  id: string;
  codigo: string;
  vuelo: {
    codigo: number;
    origen: string;
    destino: string;
    salida: { fecha: string; hora: string };
  };
  clase: ClaseVuelo;
  pasajeros: number;
  total: string;
}

export type ResultadoCancelacion =
  | { tipo: 'cancelada'; reserva: Reserva }
  /** `RESERVA_VENCIDA`: el mensaje del servidor trae el código y el plazo. */
  | { tipo: 'vencida'; mensaje: string };

/**
 * Confirmación de cancelar una reserva (`HU16-V1`). El foco inicial queda en «Volver». «Cancelar
 * reserva» llama a la API y queda deshabilitado mientras procesa. Cierra con `cancelada` o `vencida`;
 * cualquier otro error se muestra dentro del diálogo y se puede reintentar. Cerrar sin confirmar
 * (Volver, Escape o el velo) cierra con `undefined` y no llama a la API.
 */
@Component({
  selector: 'app-dialogo-cancelar-reserva',
  imports: [
    Aviso,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatIcon,
  ],
  templateUrl: './dialogo-cancelar-reserva.html',
  styleUrl: './dialogo-cancelar-reserva.scss',
})
export class DialogoCancelarReserva {
  protected readonly datos = inject<DatosCancelarReserva>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<DialogoCancelarReserva, ResultadoCancelacion>>(MatDialogRef);
  private readonly api = inject(ReservasApiService);

  protected readonly procesando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly clase = computed(() => TEXTO_CLASE[this.datos.clase]);
  protected readonly total = computed(() => pesosDeCadena(this.datos.total));

  protected async confirmar(): Promise<void> {
    if (this.procesando()) {
      return;
    }
    this.procesando.set(true);
    this.error.set(null);
    try {
      const reserva = await this.api.cancelar(this.datos.id);
      this.ref.close({ tipo: 'cancelada', reserva });
    } catch (err) {
      if (codigoDeError(err) === 'RESERVA_VENCIDA') {
        this.ref.close({ tipo: 'vencida', mensaje: mensajeDeError(err) });
        return;
      }
      this.error.set(mensajeDeError(err));
      this.procesando.set(false);
    }
  }
}
