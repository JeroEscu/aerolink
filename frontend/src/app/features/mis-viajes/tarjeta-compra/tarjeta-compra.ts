import { Component, computed, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import { CompraLista, TEXTO_CLASE, textoPasajeros } from '../../../core/modelos/reserva';
import { rutaDetalleReserva } from '../../../core/rutas';

/**
 * Una compra por salir en la pestaña Compras (`HU19-V2`): código, vuelo y ruta, fecha, hora, clase,
 * pasajeros y «Total pagado». El enlace al detalle es un chevron con nombre accesible. Con
 * `cancelable` lleva «Cancelar compra» (emite `cancelar`); si no, dice por qué no se puede (`HU19-V2`).
 * Lo que se proyecte con `acciones` va junto al total.
 */
@Component({
  selector: 'app-tarjeta-compra',
  imports: [MatButton, MatIcon, RouterLink],
  templateUrl: './tarjeta-compra.html',
  styleUrl: './tarjeta-compra.scss',
})
export class TarjetaCompra {
  readonly compra = input.required<CompraLista>();
  /** El cliente pulsó «Cancelar compra» (solo existe si la compra es cancelable). */
  readonly cancelar = output<void>();

  protected readonly detalle = computed(() => rutaDetalleReserva(this.compra().id));
  protected readonly clase = computed(() => TEXTO_CLASE[this.compra().clase]);
  protected readonly pasajeros = computed(() => textoPasajeros(this.compra().pasajeros));
  protected readonly total = computed(() => pesosDeCadena(this.compra().total));
}
