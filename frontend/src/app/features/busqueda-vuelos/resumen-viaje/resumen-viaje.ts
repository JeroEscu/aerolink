import { Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { ResultadoBusqueda } from '../../../core/modelos/busqueda';
import { RUTA_BUSCAR_VUELOS } from '../../../core/rutas';
import { TarjetaResultado } from '../tarjeta-resultado/tarjeta-resultado';

/**
 * Cómo se ofrece el viaje con un solo vuelo: `SOLO_IDA` es el flujo 1 («Cambiar vuelo»); `IDA_ABIERTA`
 * es el flujo 2 («Cambiar ida» y «Agregar regreso»). Con dos vuelos no importa (plan de la 014, §4.3).
 */
export type ModoResumen = 'SOLO_IDA' | 'IDA_ABIERTA';

/**
 * «Resumen de tu viaje» (B6): una o dos tarjetas con horas, duración, precios por clase (con
 * promoción) y cupos, y los pasajeros. Sin totales ni compra. Lo comparten el flujo 1 y el flujo 2:
 * el padre es dueño de la URL y esta pieza solo avisa qué acción se pulsó. El aviso de U5 lo pone la
 * pantalla que la aloja, una sola vez por pantalla.
 */
@Component({
  selector: 'app-resumen-viaje',
  imports: [MatButton, TarjetaResultado],
  templateUrl: './resumen-viaje.html',
  styleUrl: './resumen-viaje.scss',
})
export class ResumenViaje {
  readonly ida = input.required<ResultadoBusqueda>();
  /** El vuelo de regreso, o `null` con un solo vuelo. */
  readonly vuelta = input<ResultadoBusqueda | null>(null);
  readonly pasajeros = input.required<number>();
  /** URL que muestra el padre: el volver de la ficha (U14). */
  readonly volverA = input<string>(RUTA_BUSCAR_VUELOS);
  /** Qué acciones lleva el vuelo único; con `vuelta` se ignora. */
  readonly modo = input<ModoResumen>('SOLO_IDA');

  /** «Cambiar vuelo» (solo ida del flujo 1). */
  readonly cambiarVuelo = output<void>();
  /** «Cambiar ida» (flujo 2, con uno o dos vuelos; flujo 1 con dos). */
  readonly cambiarIda = output<void>();
  readonly cambiarRegreso = output<void>();
  /** «Agregar regreso» (flujo 2, un vuelo). */
  readonly agregarRegreso = output<void>();
}
