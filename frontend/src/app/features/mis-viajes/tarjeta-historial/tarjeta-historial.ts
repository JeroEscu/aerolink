import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { InsigniaReserva } from '../../../compartido/insignia-reserva/insignia-reserva';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import { HistorialItem, TEXTO_CLASE, textoPasajeros } from '../../../core/modelos/reserva';
import { rutaDetalleReserva } from '../../../core/rutas';

/**
 * Una entrada del Historial (`HU19-V3`): código con su etiqueta (icono y texto), «Vuelo NNNN · ruta»,
 * salida en hora del origen, clase, pasajeros y total. Sin acciones: solo el enlace al detalle, un
 * chevron con nombre accesible.
 */
@Component({
  selector: 'app-tarjeta-historial',
  imports: [InsigniaReserva, MatIcon, RouterLink],
  templateUrl: './tarjeta-historial.html',
  styleUrl: './tarjeta-historial.scss',
})
export class TarjetaHistorial {
  readonly item = input.required<HistorialItem>();
  /** Página del historial donde está la fila, para que «Volver» del detalle regrese a ella. */
  readonly volverA = input('/mis-viajes?pestana=historial');

  protected readonly detalle = computed(() => rutaDetalleReserva(this.item().id));
  protected readonly clase = computed(() => TEXTO_CLASE[this.item().clase]);
  protected readonly pasajeros = computed(() => textoPasajeros(this.item().pasajeros));
  protected readonly total = computed(() => pesosDeCadena(this.item().total));
}
