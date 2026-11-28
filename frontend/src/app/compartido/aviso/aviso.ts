import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

export type TipoAviso = 'informacion' | 'error' | 'exito' | 'aviso';

const ICONOS: Record<TipoAviso, string> = {
  informacion: 'info',
  error: 'error',
  exito: 'check_circle',
  aviso: 'warning',
};

/**
 * Aviso en bloque: el estado se comunica con icono y texto, nunca solo con color.
 * El contenido va proyectado. Los errores se anuncian como alerta; el resto, como estado.
 */
@Component({
  selector: 'app-aviso',
  imports: [MatIcon],
  templateUrl: './aviso.html',
  styleUrl: './aviso.scss',
  host: { '[class]': '"aviso aviso--" + tipo()', '[attr.role]': 'rol()' },
})
export class Aviso {
  readonly tipo = input<TipoAviso>('informacion');
  /** Símbolo propio (p. ej. `event_busy`); si no se da, el del tipo. */
  readonly icono = input<string | null>(null);

  protected readonly simbolo = computed(() => this.icono() ?? ICONOS[this.tipo()]);
  protected readonly rol = computed(() => (this.tipo() === 'error' ? 'alert' : 'status'));
}
