import { Component, computed, input, output } from '@angular/core';
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { InsigniaReserva } from '../../../compartido/insignia-reserva/insignia-reserva';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import {
  CompraLista,
  TEXTO_CLASE,
  textoFechaHora,
  textoPasajeros,
} from '../../../core/modelos/reserva';
import { rutaDetalleReserva, rutaSolucionReserva } from '../../../core/rutas';

/**
 * Una compra por salir en la pestaña Compras (`HU19-V2`): código, vuelo y ruta, fecha, hora, clase,
 * pasajeros y «Total pagado». El enlace al detalle es un chevron con nombre accesible. Con
 * `cancelable` lleva «Cancelar compra» (emite `cancelar`); si no, dice por qué no se puede (`HU19-V2`).
 * Lo que se proyecte con `acciones` va junto al total. Si la compra está pendiente de solución
 * (`ELIGE_SOLUCION`, 020) lleva su insignia, «Elige antes del DD/MM/AAAA, HH:MM» y «Elegir solución»
 * hacia `/mis-viajes/:id/solucion`; sin «Cancelar compra».
 */
@Component({
  selector: 'app-tarjeta-compra',
  imports: [InsigniaReserva, MatAnchor, MatButton, MatIcon, RouterLink],
  templateUrl: './tarjeta-compra.html',
  styleUrl: './tarjeta-compra.scss',
})
export class TarjetaCompra {
  readonly compra = input.required<CompraLista>();
  /** El cliente pulsó «Cancelar compra» (solo existe si la compra es cancelable). */
  readonly cancelar = output<void>();

  protected readonly detalle = computed(() => rutaDetalleReserva(this.compra().id));
  protected readonly pendiente = computed(() => this.compra().etiqueta === 'ELIGE_SOLUCION');
  protected readonly rutaSolucion = computed(() => rutaSolucionReserva(this.compra().id));
  /** «26/11/2026, 06:40» en hora de Colombia, o vacío si no hay plazo. */
  protected readonly plazo = computed(() => {
    const iso = this.compra().plazoSolucion;
    return iso === null ? '' : textoFechaHora(iso).replace(' a las ', ', ');
  });
  protected readonly clase = computed(() => TEXTO_CLASE[this.compra().clase]);
  protected readonly pasajeros = computed(() => textoPasajeros(this.compra().pasajeros));
  protected readonly total = computed(() => pesosDeCadena(this.compra().total));
}
