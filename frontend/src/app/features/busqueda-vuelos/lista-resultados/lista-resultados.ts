import { Component, computed, ElementRef, input, output, viewChild } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { PaginadorNumerado } from '../../../compartido/paginador-numerado/paginador-numerado';
import { OrdenBusqueda, PaginaBusqueda } from '../../../core/modelos/busqueda';
import { RUTA_BUSCAR_VUELOS } from '../../../core/rutas';
import { AccionTarjeta, TarjetaResultado } from '../tarjeta-resultado/tarjeta-resultado';

/**
 * Lista de resultados de la búsqueda (`HU14-V2`): conteo, «Ordenar por», tarjetas con su acción y
 * paginador. El estado vacío lo pone cada padre como contenido proyectado (`<ng-content>`), que
 * solo se muestra cuando la página no trae vuelos. El padre es dueño de la URL: esta lista solo
 * avisa (`ordenar`, `cambiarPagina`, `elegir`).
 */
@Component({
  selector: 'app-lista-resultados',
  imports: [MatIcon, PaginadorNumerado, TarjetaResultado],
  templateUrl: './lista-resultados.html',
  styleUrl: './lista-resultados.scss',
})
export class ListaResultados {
  readonly pagina = input.required<PaginaBusqueda>();
  readonly orden = input<OrdenBusqueda>('SALIDA');
  /** URL de la búsqueda que muestra la lista: el volver de la ficha (U14). */
  readonly volverA = input<string>(RUTA_BUSCAR_VUELOS);
  /** Acción principal de cada tarjeta; por defecto ninguna (solo «Ver detalle»). */
  readonly accion = input<AccionTarjeta>('NINGUNA');

  /** Cabecera visible de los resultados: a ella baja el desplazamiento tras buscar. */
  readonly cabecera = viewChild<ElementRef<HTMLElement>>('cabecera');
  /** Encabezado para lectores de pantalla: recibe el foco tras buscar. */
  readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  /** «Salida», o «Precio» (el segundo clic invierte el sentido, lo decide el padre). */
  readonly ordenar = output<'SALIDA' | 'PRECIO'>();
  readonly cambiarPagina = output<number>();
  /** Se pulsó la acción de la tarjeta de este vuelo (código). */
  readonly elegir = output<number>();

  protected readonly conteo = computed(() => {
    const p = this.pagina();
    if (p.total > p.tamano) {
      const primero = (p.pagina - 1) * p.tamano + 1;
      const ultimo = Math.min(p.total, p.pagina * p.tamano);
      return `Mostrando ${primero}–${ultimo} de ${p.total} vuelos`;
    }
    return p.total === 1 ? '1 vuelo encontrado' : `${p.total} vuelos encontrados`;
  });

  protected readonly ordenPrecio = computed(() => {
    const o = this.orden();
    return o === 'SALIDA' ? null : o;
  });
}
