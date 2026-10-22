import { Component, computed, effect, input, signal } from '@angular/core';

/**
 * Círculo con la imagen de perfil o, si no hay o no carga, las iniciales. Decorativo: el
 * nombre accesible lo da quien lo usa. Tamaños: `barra` (32 px) y `grande`.
 */
@Component({
  selector: 'app-avatar',
  templateUrl: './avatar.html',
  styleUrl: './avatar.scss',
  host: { '[class]': '"avatar avatar--" + tamano()', 'aria-hidden': 'true' },
})
export class Avatar {
  readonly imagen = input<string | null>(null);
  readonly iniciales = input('');
  readonly tamano = input<'barra' | 'grande'>('barra');

  /** Se reinicia cada vez que cambia la URL, para volver a intentar. */
  protected readonly imagenFallida = signal(false);
  protected readonly mostrarImagen = computed(() => !!this.imagen() && !this.imagenFallida());

  constructor() {
    effect(() => {
      this.imagen();
      this.imagenFallida.set(false);
    });
  }
}
