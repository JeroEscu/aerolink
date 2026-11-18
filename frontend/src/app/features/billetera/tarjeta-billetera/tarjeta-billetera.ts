import { Component, computed, input, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import {
  datoTarjeta,
  pesosDeCadena,
  Tarjeta,
  textoVencimiento,
} from '../../../core/modelos/billetera';

/**
 * Tarjeta de la lista «Mis tarjetas» (tarjeta seleccionable de `DESIGN.md`): un botón con
 * `aria-pressed` que elige la tarjeta. Una vencida sigue visible, con su insignia y sin «Recargar».
 */
@Component({
  selector: 'app-tarjeta-billetera',
  imports: [MatIcon],
  templateUrl: './tarjeta-billetera.html',
  styleUrl: './tarjeta-billetera.scss',
  host: { '[class.elegida]': 'elegida()', '[class.vencida]': 'tarjeta().vencida' },
})
export class TarjetaBilletera {
  readonly tarjeta = input.required<Tarjeta>();
  readonly elegida = input(false);
  readonly elegir = output<string>();

  protected readonly dato = computed(() => datoTarjeta(this.tarjeta()));
  protected readonly vencimiento = computed(() => textoVencimiento(this.tarjeta().vencimiento));
  protected readonly saldo = computed(() => pesosDeCadena(this.tarjeta().saldo));
}
