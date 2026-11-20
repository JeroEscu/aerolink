import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import {
  ReservaLista,
  TEXTO_CLASE,
  textoPagaAntes,
  textoPasajeros,
} from '../../../core/modelos/reserva';
import { rutaDetalleReserva } from '../../../core/rutas';

/**
 * Una reserva vigente en la pestaña Reservas (`HU19-V1`): código, «Vence hoy» (solo texto con icono,
 * sin resaltar la fila ni contar el tiempo, clarificación 7), vuelo y ruta, fecha, hora, clase,
 * pasajeros, el plazo en hora de Colombia y el total. El enlace al detalle es un chevron con nombre
 * accesible. Lo que se proyecte con `acciones` (p. ej. «Cancelar») va junto al total.
 */
@Component({
  selector: 'app-tarjeta-reserva',
  imports: [MatIcon, RouterLink],
  templateUrl: './tarjeta-reserva.html',
  styleUrl: './tarjeta-reserva.scss',
})
export class TarjetaReserva {
  readonly reserva = input.required<ReservaLista>();

  protected readonly detalle = computed(() => rutaDetalleReserva(this.reserva().id));
  protected readonly clase = computed(() => TEXTO_CLASE[this.reserva().clase]);
  protected readonly pasajeros = computed(() => textoPasajeros(this.reserva().pasajeros));
  protected readonly total = computed(() => pesosDeCadena(this.reserva().total));
  protected readonly plazo = computed(() => textoPagaAntes(this.reserva().fechaVencimiento));
}
