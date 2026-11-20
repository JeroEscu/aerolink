import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { EtiquetaReserva } from '../../core/modelos/reserva';

const DATOS: Record<EtiquetaReserva, { texto: string; icono: string }> = {
  RESERVADA: { texto: 'Reservada', icono: 'schedule' },
  VENCIDA: { texto: 'Vencida', icono: 'event_busy' },
  CANCELADA: { texto: 'Cancelada', icono: 'block' },
  PAGADA: { texto: 'Pagada', icono: 'check_circle' },
};

/**
 * Insignia de estado del viaje (DESIGN.md §5): Reservada (reloj, Información), Vencida (calendario
 * tachado, Aviso) y Cancelada (círculo tachado, neutra). Siempre con icono y texto, sin mayúsculas.
 */
@Component({
  selector: 'app-insignia-reserva',
  imports: [MatIcon],
  templateUrl: './insignia-reserva.html',
  styleUrl: './insignia-reserva.scss',
  host: { '[class]': '"insignia insignia--" + etiqueta().toLowerCase()' },
})
export class InsigniaReserva {
  readonly etiqueta = input.required<EtiquetaReserva>();
  protected readonly datos = computed(() => DATOS[this.etiqueta()]);
}
