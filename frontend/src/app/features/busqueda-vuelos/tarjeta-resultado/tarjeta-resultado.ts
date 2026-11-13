import { Component, computed, input, output } from '@angular/core';
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { ImagenVuelo } from '../../../compartido/imagen-vuelo/imagen-vuelo';
import { InsigniaTipoVuelo } from '../../../compartido/insignia-tipo-vuelo/insignia-tipo-vuelo';
import { PrecioPromocion } from '../../../compartido/precio-promocion/precio-promocion';
import { ResultadoBusqueda } from '../../../core/modelos/busqueda';
import { ClaseVuelo, formatoDuracion } from '../../../core/modelos/vuelo';
import { RUTA_BUSCAR_VUELOS, rutaFichaVuelo } from '../../../core/rutas';

interface FilaClase {
  clase: ClaseVuelo;
  nombre: string;
  costo: number;
  precio: number;
  cupos: number;
  textoCupos: string;
  sinCupos: boolean;
}

/**
 * Tarjeta de un resultado de la búsqueda (`HU14-V2-D` y `-M`). Muestra siempre las dos clases con
 * su precio (con promoción si la hay) y sus cupos; una clase en 0 dice «0 cupos» en Error. No
 * tiene acciones de compra: «Ver detalle» lleva a la ficha y «Buscar regreso» avisa al padre, que
 * arma la URL con los criterios de la búsqueda actual.
 */
@Component({
  selector: 'app-tarjeta-resultado',
  imports: [
    MatAnchor,
    MatButton,
    MatIcon,
    RouterLink,
    ImagenVuelo,
    InsigniaTipoVuelo,
    PrecioPromocion,
  ],
  templateUrl: './tarjeta-resultado.html',
  styleUrl: './tarjeta-resultado.scss',
})
export class TarjetaResultado {
  readonly vuelo = input.required<ResultadoBusqueda>();
  /** URL de la búsqueda que muestra la tarjeta (con criterios, orden y página): el volver de la ficha (U14). */
  readonly volverA = input<string>(RUTA_BUSCAR_VUELOS);
  protected readonly estadoFicha = computed(() => ({ volverA: this.volverA() }));
  /** El usuario pidió buscar el regreso de este vuelo (código). */
  readonly buscarRegreso = output<number>();

  protected readonly duracion = computed(() => formatoDuracion(this.vuelo().duracionMinutos));
  protected readonly ficha = computed(() => rutaFichaVuelo(this.vuelo().codigo));

  protected readonly clases = computed<FilaClase[]>(() => {
    const { ECONOMICA, PRIMERA } = this.vuelo().clases;
    const fila = (clase: ClaseVuelo, nombre: string, datos: typeof ECONOMICA): FilaClase => ({
      clase,
      nombre,
      costo: datos.costo,
      precio: datos.precio,
      cupos: datos.cupos,
      textoCupos: datos.cupos === 1 ? '1 cupo' : `${datos.cupos} cupos`,
      sinCupos: datos.cupos === 0,
    });
    return [fila('ECONOMICA', 'Económica', ECONOMICA), fila('PRIMERA', 'Primera clase', PRIMERA)];
  });
}
