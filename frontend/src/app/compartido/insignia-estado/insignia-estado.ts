import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { EstadoAdministrador } from '../../core/modelos/administrador';

const DATOS: Record<EstadoAdministrador, { texto: string; icono: string }> = {
  ACTIVO: { texto: 'Activo', icono: 'check_circle' },
  BLOQUEADO: { texto: 'Bloqueado', icono: 'lock' },
  DESACTIVADO: { texto: 'Desactivado', icono: 'block' },
  PENDIENTE_REGISTRO: { texto: 'Pendiente', icono: 'schedule' },
};

/**
 * Insignia de estado de cuenta: fondo suave y texto del estado, siempre con
 * icono y texto. No es interactiva.
 */
@Component({
  selector: 'app-insignia-estado',
  imports: [MatIcon],
  templateUrl: './insignia-estado.html',
  styleUrl: './insignia-estado.scss',
  host: { '[class]': '"insignia insignia--" + estado().toLowerCase()' },
})
export class InsigniaEstado {
  readonly estado = input.required<EstadoAdministrador>();
  protected readonly datos = computed(() => DATOS[this.estado()]);
}
