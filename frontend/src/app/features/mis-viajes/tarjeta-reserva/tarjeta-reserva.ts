import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import { ReservaLista, textoPagaAntes } from '../../../core/modelos/reserva';
import { rutaDetalleReserva } from '../../../core/rutas';

/**
 * Una reserva vigente en la pestaña Reservas (`HU19-V1`): código, «Vence hoy» (solo texto con icono,
 * sin resaltar la fila ni contar el tiempo, clarificación 7), vuelo y ruta, el plazo en hora de
 * Colombia y el total. El enlace al detalle es un chevron con nombre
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
  protected readonly total = computed(() => pesosDeCadena(this.reserva().total));
  protected readonly plazo = computed(() => textoPagaAntes(this.reserva().fechaVencimiento));
}
