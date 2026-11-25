import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { EtiquetaReserva } from '../../core/modelos/reserva';

/** Etiqueta → texto e icono (plan 019 §8.2): siempre van los dos, el color no basta. */
export const DATOS_ETIQUETA: Record<EtiquetaReserva, { texto: string; icono: string }> = {
  RESERVADA: { texto: 'Reservada', icono: 'schedule' },
  VENCIDA: { texto: 'Vencida', icono: 'event_busy' },
  CANCELADA: { texto: 'Cancelada', icono: 'block' },
  PAGADA: { texto: 'Pagada', icono: 'check_circle' },
  REALIZADA: { texto: 'Realizada', icono: 'check_circle' },
  CANCELADA_AEROLINEA: { texto: 'Cancelada por la aerolínea', icono: 'error' },
  ELIGE_SOLUCION: { texto: 'Elige tu solución', icono: 'pending_actions' },
  REEMBOLSADA_AUTOMATICAMENTE: { texto: 'Reembolsada automáticamente', icono: 'currency_exchange' },
};

/**
 * Insignia de estado del viaje (DESIGN.md §5): Reservada (reloj, Información), Pagada y Realizada
 * (verificación, Éxito), Vencida (calendario tachado, Aviso), Cancelada (círculo tachado, neutra) y
 * Cancelada por la aerolínea (exclamación, Error), Elige tu solución (Aviso) y Reembolsada
 * automáticamente (neutra). Siempre con icono y texto, sin mayúsculas.
 */
@Component({
  selector: 'app-insignia-reserva',
  imports: [MatIcon],
  templateUrl: './insignia-reserva.html',
  styleUrl: './insignia-reserva.scss',
  host: { '[class]': '"insignia insignia--" + clase()' },
})
export class InsigniaReserva {
  readonly etiqueta = input.required<EtiquetaReserva>();
  /** `CANCELADA_AEROLINEA` pasa a `cancelada_aerolinea` y se pinta como `insignia--error`. */
  protected readonly clase = computed(() => this.etiqueta().toLowerCase());
  protected readonly datos = computed(() => DATOS_ETIQUETA[this.etiqueta()]);
}
