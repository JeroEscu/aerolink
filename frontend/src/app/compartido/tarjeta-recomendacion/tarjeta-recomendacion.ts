import { Component, computed, input } from '@angular/core';
import { MatAnchor } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { VueloRecomendado } from '../../core/modelos/recomendacion';
import { rutaFichaVuelo } from '../../core/rutas';
import { ImagenVuelo } from '../imagen-vuelo/imagen-vuelo';
import { InsigniaTipoVuelo } from '../insignia-tipo-vuelo/insignia-tipo-vuelo';
import { PrecioPromocion } from '../precio-promocion/precio-promocion';

/**
 * Tarjeta de un vuelo recomendado (`HU27-V3`): imagen, código y tipo, ruta, salida con zona,
 * precio «desde» de la clase que corresponda (D6) y «Ver vuelo». Sin motivo (RV19). Es de
 * presentación: la página o la sección le pasa el vuelo y el estado de navegación hacia la ficha.
 */
@Component({
  selector: 'app-tarjeta-recomendacion',
  imports: [RouterLink, MatAnchor, MatIcon, ImagenVuelo, InsigniaTipoVuelo, PrecioPromocion],
  templateUrl: './tarjeta-recomendacion.html',
  styleUrl: './tarjeta-recomendacion.scss',
})
export class TarjetaRecomendacion {
  readonly vuelo = input.required<VueloRecomendado>();
  /** Nivel del título de la ruta (2 en la página, 3 dentro de una sección con título). */
  readonly nivel = input<2 | 3>(2);
  /** Estado de la navegación hacia la ficha: `{ volverA }` (U14). */
  readonly estadoFicha = input<{ volverA: string }>();

  protected readonly ficha = computed(() => rutaFichaVuelo(this.vuelo().codigo));
  protected readonly clase = computed(() =>
    this.vuelo().claseDesde === 'PRIMERA' ? 'Primera' : 'Económica',
  );
  /** «Desde · Económica» o, con promoción, «Precio con promoción · Económica». */
  protected readonly etiquetaPrecio = computed(
    () => `${this.vuelo().promocion === null ? 'Desde' : 'Precio con promoción'} · ${this.clase()}`,
  );
}
