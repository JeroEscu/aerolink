import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { formatoPesos } from '../../core/modelos/vuelo';

/**
 * Precio de una clase: con promoción, el original tachado, la insignia «-X %» y el final en 700;
 * sin promoción, solo el precio. Los lectores de pantalla oyen «Antes $ X, ahora $ Y, descuento
 * X %» (DESIGN.md §9) y no la versión visual. El tamaño de letra lo hereda del contenedor.
 */
@Component({
  selector: 'app-precio-promocion',
  imports: [MatIcon],
  templateUrl: './precio-promocion.html',
  styleUrl: './precio-promocion.scss',
})
export class PrecioPromocion {
  /** Costo base */
  readonly costo = input.required<number>();
  /** Precio final (igual al costo si no hay promoción) */
  readonly precio = input.required<number>();
  /** Porcentaje aplicado, o null si no hay promoción */
  readonly porcentaje = input<number | null>(null);

  protected readonly original = computed(() => formatoPesos(this.costo()));
  protected readonly final = computed(() => formatoPesos(this.precio()));
}
