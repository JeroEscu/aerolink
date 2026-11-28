import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

export type EstadoInsigniaCheckin = 'HECHO' | 'PENDIENTE';

const DATOS: Record<EstadoInsigniaCheckin, { texto: string; icono: string }> = {
  HECHO: { texto: 'Check-in hecho', icono: 'check_circle' },
  PENDIENTE: { texto: 'Check-in pendiente', icono: 'schedule' },
};

/**
 * Insignia del check-in de un viajero (`HU23-V3`, `V14`): «Check-in hecho» (verificación, Éxito) o
 * «Check-in pendiente» (reloj, neutra). Siempre con icono y texto; no es interactiva.
 */
@Component({
  selector: 'app-insignia-checkin',
  imports: [MatIcon],
  template: `<mat-icon fontSet="material-symbols-outlined" aria-hidden="true">{{
      datos().icono
    }}</mat-icon
    >{{ datos().texto }}`,
  styleUrl: './insignia-checkin.scss',
  host: { '[class]': '"insignia insignia--" + estado().toLowerCase()' },
})
export class InsigniaCheckin {
  readonly estado = input.required<EstadoInsigniaCheckin>();
  protected readonly datos = computed(() => DATOS[this.estado()]);
}
