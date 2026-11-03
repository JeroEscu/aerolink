import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { EstadoVuelo } from '../../core/modelos/vuelo';

const DATOS: Record<EstadoVuelo, { texto: string; icono: string }> = {
  PROGRAMADO: { texto: 'PROGRAMADO', icono: 'schedule' },
  REALIZADO: { texto: 'REALIZADO', icono: 'check_circle' },
  CANCELADO: { texto: 'CANCELADO', icono: 'block' },
};

/** Insignia de estado de vuelo: siempre con icono y texto en mayúsculas. No es interactiva. */
@Component({
  selector: 'app-insignia-vuelo',
  imports: [MatIcon],
  templateUrl: './insignia-vuelo.html',
  styleUrl: './insignia-vuelo.scss',
  host: { '[class]': '"insignia insignia--" + estado().toLowerCase()' },
})
export class InsigniaVuelo {
  readonly estado = input.required<EstadoVuelo>();
  protected readonly datos = computed(() => DATOS[this.estado()]);
}
