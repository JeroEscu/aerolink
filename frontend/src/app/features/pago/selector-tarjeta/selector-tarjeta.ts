import { Component, input, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatRadioButton, MatRadioChange, MatRadioGroup } from '@angular/material/radio';
import {
  datoTarjeta,
  pesosDeCadena,
  Tarjeta,
  textoVencimiento,
} from '../../../core/modelos/billetera';

/**
 * Selector de la tarjeta de pago (`HU17-V9`, «Tarjeta seleccionable» de DESIGN.md §5): un
 * `mat-radio-group` con cada tarjeta en una tarjeta con borde Línea; la elegida pasa a Cian suave con
 * borde Marino de 2 px. Una tarjeta vencida va deshabilitada, sobre Fondo y con su insignia «Vencida».
 * Muestra tipo, últimos 4 dígitos, vencimiento y saldo: nunca el número completo.
 */
@Component({
  selector: 'app-selector-tarjeta',
  imports: [MatIcon, MatRadioButton, MatRadioGroup],
  templateUrl: './selector-tarjeta.html',
  styleUrl: './selector-tarjeta.scss',
})
export class SelectorTarjeta {
  readonly tarjetas = input.required<Tarjeta[]>();
  /** Id de la tarjeta elegida, o `null` */
  readonly seleccionada = input<string | null>(null);
  /** Mientras se paga no se puede cambiar de tarjeta */
  readonly deshabilitado = input(false);
  readonly nombre = input('Tarjeta de pago');

  readonly seleccion = output<string>();

  protected dato(t: Tarjeta): string {
    return datoTarjeta(t);
  }

  protected vence(t: Tarjeta): string {
    return `${t.vencida ? 'Venció' : 'Vence'} ${textoVencimiento(t.vencimiento)}`;
  }

  protected saldo(t: Tarjeta): string {
    return pesosDeCadena(t.saldo);
  }

  protected alCambiar(evento: MatRadioChange): void {
    this.seleccion.emit(evento.value as string);
  }
}
