import { Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { ViajeroCheckin } from '../../../core/check-in/check-in.modelos';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { codigoDeError, mensajeDeError } from '../../../core/errores/error-api';
import { ChipSilla } from '../chip-silla/chip-silla';
import { AbrirMapaSillas } from '../mapa-sillas/abrir-mapa-sillas';

export const TITULO_NO_SE_PUDO_CONFIRMAR = 'No pudimos confirmar tu check-in.';
export const MOTIVO_CAMBIO_USADO = 'Ya usaste el cambio de silla; no se puede volver a cambiar.';

/**
 * Paso 2 del check-in (`HU23-V6`, `V10`): cada viajero verificado con la silla que se le apartó y
 * «Confirmar check-in». «Cambiar silla» (HU-24) abre el mapa de sillas del viajero; con el cambio
 * usado va deshabilitado y dice por qué. Si la ventana cerró entre los dos pasos el servidor rechaza
 * todo: no se confirma ninguno y las sillas siguen asignadas.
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

  private readonly mapa = inject(AbrirMapaSillas);

  protected readonly viajeros = computed(() => this.estado.viajerosIniciados());
  protected readonly confirmando = signal(false);
  /** El mapa de sillas de un viajero está abierto */
  protected readonly cambiando = signal(false);
  /** Tras el error de ventana no se vuelve a confirmar: se busca otra reserva o se recarga */
  protected readonly bloqueado = signal(false);
  protected readonly motivoCambioUsado = MOTIVO_CAMBIO_USADO;

  /** Abre el mapa de sillas del viajero y aplica cómo terminó (`HU24-V2`, `V5`). */
  protected async cambiar(viajero: ViajeroCheckin): Promise<void> {
    const resumen = this.estado.resumen();
    const token = this.estado.token();
    if (!resumen || !token || this.cambiando()) {
      return;
    }
    this.cambiando.set(true);
    this.estado.avisoPaso.set(null);
    try {
      const resultado = await this.mapa.abrir({
        token,
        viajero,
        vuelo: `Vuelo ${resumen.vuelo.codigo} · ${resumen.vuelo.origen} → ${resumen.vuelo.destino}`,
      });
      switch (resultado?.tipo) {
        case 'CAMBIADO':
          this.estado.alCambiarSilla(resultado.token, resultado.viajero);
          this.estado.avisoPaso.set({
            tipo: 'exito',
            texto: `Silla cambiada: ${resultado.viajero.nombre} ahora va en la ${resultado.viajero.silla ?? ''}.`,
          });
          break;
        case 'USADO':
          this.estado.alCambiarSilla(token, { ...viajero, cambioSillaUsado: true });
          break;
        case 'VENCIDO':
          this.estado.vencer(resultado.mensaje);
          break;
      }
    } finally {
      this.cambiando.set(false);
    }
  }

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
