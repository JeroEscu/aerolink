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
import { rutaCheckInCompra, rutaDetalleReserva, rutaSolucionReserva } from '../../../core/rutas';

/**
 * Una compra por salir en la pestaña Compras (`HU19-V2`): código, vuelo y ruta, fecha, hora, clase,
 * pasajeros y «Total pagado». El enlace al detalle es un chevron con nombre accesible. Con
 * `cancelable` lleva «Cancelar compra» (emite `cancelar`); si no, dice por qué no se puede (`HU19-V2`).
 * Lo que se proyecte con `acciones` va junto al total. Si la compra está pendiente de solución
 * (`ELIGE_SOLUCION`, 020) lleva su insignia, «Elige antes del DD/MM/AAAA, HH:MM» y «Elegir solución»
 * hacia `/mis-viajes/:id/solucion`; sin «Cancelar compra».
 *
 * Check-in (`HU23-V12`): con `checkin.estado` `DISPONIBLE` lleva «Check-in online» (a
 * `/mis-viajes/:id/check-in`); con `NO_HABILITADO`, la fecha de apertura; con `COMPLETO`, «Descargar
 * pasabordo» (emite `pasabordos` para abrir el diálogo de `HU23-V13`); con `NO_APLICA`, nada.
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
  /** El cliente pulsó «Descargar pasabordo» (solo con el check-in completo) */
  readonly pasabordos = output<void>();

  protected readonly rutaCheckIn = computed(() => rutaCheckInCompra(this.compra().id));
  protected readonly checkinDisponible = computed(
    () => !this.pendiente() && this.compra().checkin.estado === 'DISPONIBLE',
  );
  protected readonly checkinCompleto = computed(
    () => !this.pendiente() && this.compra().checkin.estado === 'COMPLETO',
  );
  /** «El check-in abre el 06/12/2026 a las 19:40 (hora de Cali, UTC-5).» */
  protected readonly aperturaCheckin = computed(() => {
    const { estado, apertura } = this.compra().checkin;
    return this.pendiente() || estado !== 'NO_HABILITADO' || apertura === null
      ? ''
      : `El check-in abre el ${apertura.fecha} a las ${apertura.hora} (hora de ${apertura.ciudad}, ${apertura.zona}).`;
  });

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
