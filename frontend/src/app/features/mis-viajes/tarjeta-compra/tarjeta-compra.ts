import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import { CompraLista, TEXTO_CLASE, textoPasajeros } from '../../../core/modelos/reserva';
import { rutaDetalleReserva } from '../../../core/rutas';

/**
 * Una compra por salir en la pestaña Compras (`HU19-V2`): código, vuelo y ruta, fecha, hora, clase,
 * pasajeros y «Total pagado». El enlace al detalle es un chevron con nombre accesible. Sin «Cancelar
 * compra» (019). Lo que se proyecte con `acciones` va junto al total.
 */
@Component({
  selector: 'app-tarjeta-compra',
  imports: [MatIcon, RouterLink],
  templateUrl: './tarjeta-compra.html',
  styleUrl: './tarjeta-compra.scss',
})
export class TarjetaCompra {
  readonly compra = input.required<CompraLista>();

  protected readonly detalle = computed(() => rutaDetalleReserva(this.compra().id));
  protected readonly clase = computed(() => TEXTO_CLASE[this.compra().clase]);
  protected readonly pasajeros = computed(() => textoPasajeros(this.compra().pasajeros));
  protected readonly total = computed(() => pesosDeCadena(this.compra().total));
}
