import { Component, computed, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import {
  datoTarjeta,
  pesosDeCadena,
  Tarjeta,
  textoVencimiento,
} from '../../../core/modelos/billetera';
import { rutaRecargar } from '../../../core/rutas';

/**
 * Tarjeta de la lista «Mis tarjetas» (tarjeta seleccionable de `DESIGN.md`): un botón con
 * `aria-pressed` que elige la tarjeta. Una vencida sigue visible, con su insignia y sin «Recargar».
 */
@Component({
  selector: 'app-tarjeta-billetera',
  imports: [MatButton, MatIcon, RouterLink],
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
  protected readonly rutaRecarga = computed(() => rutaRecargar(this.tarjeta().id));
  protected readonly saldo = computed(() => pesosDeCadena(this.tarjeta().saldo));
}
