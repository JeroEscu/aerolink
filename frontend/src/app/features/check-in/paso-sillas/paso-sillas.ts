import { Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { ViajeroCheckin } from '../../../core/check-in/check-in.modelos';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { codigoDeError, mensajeDeError } from '../../../core/errores/error-api';
import { ChipSilla } from '../chip-silla/chip-silla';

export const TITULO_NO_SE_PUDO_CONFIRMAR = 'No pudimos confirmar tu check-in.';
export const MOTIVO_CAMBIO_USADO = 'Ya usaste tu único cambio de silla.';

/**
 * Paso 2 del check-in (`HU23-V6`, `V10`): cada viajero verificado con la silla que se le apartó y
 * «Confirmar check-in». «Cambiar silla» (HU-24) solo aparece cuando la pantalla lo habilita
 * (`conCambio`): con el cambio usado va deshabilitado y dice por qué. Si la ventana cerró entre los
 * dos pasos el servidor rechaza todo: no se confirma ninguno y las sillas siguen asignadas.
 */
@Component({
  selector: 'app-paso-sillas',
  imports: [MatButton, MatIcon, MatProgressSpinner, ChipSilla],
  templateUrl: './paso-sillas.html',
  styleUrl: './paso-sillas.scss',
})
export class PasoSillas {
  private readonly api = inject(CheckInApiService);
  protected readonly estado = inject(EstadoCheckin);

  /** Muestra «Cambiar silla» (lo habilita el mapa de sillas, HU-24) */
  readonly conCambio = input(false);
  /** El cliente pidió cambiar la silla de este viajero */
  readonly cambiar = output<ViajeroCheckin>();

  protected readonly viajeros = computed(() => this.estado.viajerosIniciados());
  protected readonly confirmando = signal(false);
  /** Tras el error de ventana no se vuelve a confirmar: se busca otra reserva o se recarga */
  protected readonly bloqueado = signal(false);
  protected readonly motivoCambioUsado = MOTIVO_CAMBIO_USADO;

  protected async confirmar(): Promise<void> {
    if (this.confirmando() || this.bloqueado()) {
      return;
    }
    this.confirmando.set(true);
    this.estado.avisoPaso.set(null);
    try {
      this.estado.alConfirmar(await this.api.confirmar(this.estado.token() ?? ''));
    } catch (err) {
      this.alFallar(err);
    } finally {
      this.confirmando.set(false);
    }
  }

  private alFallar(err: unknown): void {
    const mensaje = mensajeDeError(err);
    switch (codigoDeError(err)) {
      case 'CHECKIN_VENCIDO':
        this.estado.vencer(mensaje);
        return;
      case 'CHECKIN_NO_DISPONIBLE':
        // La ventana cerró o la compra cambió entre un paso y el otro: nada se confirmó (`HU23-V10`).
        this.bloqueado.set(true);
        this.estado.avisoPaso.set({
          tipo: 'error',
          icono: 'event_busy',
          titulo: TITULO_NO_SE_PUDO_CONFIRMAR,
          texto: mensaje,
        });
        return;
      default:
        this.estado.avisoPaso.set({ tipo: 'error', icono: 'error', texto: mensaje });
    }
  }
}
