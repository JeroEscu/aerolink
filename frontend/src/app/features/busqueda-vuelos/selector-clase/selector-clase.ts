import { Component, computed, input, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { PrecioPromocion } from '../../../compartido/precio-promocion/precio-promocion';
import { ResultadoBusqueda } from '../../../core/modelos/busqueda';
import { TEXTO_CLASE } from '../../../core/modelos/reserva';
import { ClaseVuelo } from '../../../core/modelos/vuelo';

interface OpcionClase {
  clase: ClaseVuelo;
  nombre: string;
  costo: number;
  precio: number;
  cupos: number;
  alcanza: boolean;
  textoCupos: string;
}

/**
 * Clase de un vuelo (J1, X5): dos tarjetas seleccionables dentro de un `radiogroup`. Cada una es un
 * botón de radio nativo (flechas, Tab y espacio sin código); la que no alcanza para todos los
 * pasajeros queda deshabilitada y dice por qué (`HU15-V2`). El padre es dueño de la clase elegida.
 */
@Component({
  selector: 'app-selector-clase',
  imports: [MatIcon, PrecioPromocion],
  templateUrl: './selector-clase.html',
  styleUrl: './selector-clase.scss',
})
export class SelectorClase {
  readonly vuelo = input.required<ResultadoBusqueda>();
  readonly pasajeros = input.required<number>();
  readonly clase = input.required<ClaseVuelo>();
  /** Distingue los grupos de radio cuando hay dos vuelos en la pantalla */
  readonly nombre = input.required<string>();
  readonly cambio = output<ClaseVuelo>();

  protected readonly opciones = computed<OpcionClase[]>(() => {
    const { ECONOMICA, PRIMERA } = this.vuelo().clases;
    const n = this.pasajeros();
    const opcion = (clase: ClaseVuelo, datos: typeof ECONOMICA): OpcionClase => ({
      clase,
      nombre: TEXTO_CLASE[clase],
      costo: datos.costo,
      precio: datos.precio,
      cupos: datos.cupos,
      alcanza: datos.cupos >= n,
      textoCupos: datos.cupos === 1 ? '1 cupo disponible' : `${datos.cupos} cupos disponibles`,
    });
    return [opcion('ECONOMICA', ECONOMICA), opcion('PRIMERA', PRIMERA)];
  });

  protected readonly textoSinCupos = computed(() => {
    const n = this.pasajeros();
    return n === 1
      ? 'Sin cupos suficientes para 1 pasajero'
      : `Sin cupos suficientes para ${n} pasajeros`;
  });

  protected elegir(opcion: OpcionClase): void {
    if (opcion.alcanza && opcion.clase !== this.clase()) {
      this.cambio.emit(opcion.clase);
    }
  }
}
