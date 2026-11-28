import { Component, computed, input } from '@angular/core';
import { MatAnchor } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { ImagenVuelo } from '../../../compartido/imagen-vuelo/imagen-vuelo';
import { PrecioPromocion } from '../../../compartido/precio-promocion/precio-promocion';
import { Noticia, TipoNoticia } from '../../../core/modelos/noticia';
import { rutaFichaVuelo } from '../../../core/rutas';

const TIPOS: Record<TipoNoticia, { texto: string; icono: string }> = {
  VUELO: { texto: 'Nuevo vuelo', icono: 'flight' },
  PROMOCION: { texto: 'Promoción', icono: 'sell' },
  CANCELACION: { texto: 'Cancelación por fuerza mayor', icono: 'block' },
};

/**
 * Tarjeta de una noticia (`HU25-V1`): imagen, insignias, título, ruta, salida con zona,
 * publicación y, según el tipo, el precio de económica o el motivo de la cancelación. Es de
 * presentación: la página le pasa la noticia y el estado de navegación hacia la ficha (U14).
 */
@Component({
  selector: 'app-tarjeta-noticia',
  imports: [RouterLink, MatAnchor, MatIcon, ImagenVuelo, PrecioPromocion],
  templateUrl: './tarjeta-noticia.html',
  styleUrl: './tarjeta-noticia.scss',
})
export class TarjetaNoticia {
  readonly noticia = input.required<Noticia>();
  /** Estado de la navegación hacia la ficha: `{ volverA }` */
  readonly estadoFicha = input<{ volverA: string }>();

  protected readonly tipo = computed(() => TIPOS[this.noticia().tipo]);
  protected readonly esAviso = computed(() => this.noticia().tipo === 'CANCELACION');
  protected readonly ficha = computed(() => rutaFichaVuelo(this.noticia().codigoVuelo));

  /** «30/11/2026 · 06:50 · Medellín, UTC-5 · Publicada el 28/11/2026». */
  protected readonly detalle = computed(() => {
    const n = this.noticia();
    const publicada = n.fechaPublicacion.split(' ')[0];
    return `${n.salida.fecha} · ${n.salida.hora} · ${n.salida.ciudad}, ${n.salida.zona} · Publicada el ${publicada}`;
  });

  protected readonly costo = computed(() => Number(this.noticia().precio?.costo ?? 0));
  protected readonly precioFinal = computed(() => Number(this.noticia().precio?.precioFinal ?? 0));
  protected readonly porcentaje = computed(() => this.noticia().precio?.porcentaje ?? null);
}
