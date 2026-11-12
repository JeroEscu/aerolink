import { Component, computed, ElementRef, inject, input } from '@angular/core';
import { afterNextRender } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { InsigniaVuelo } from '../../../compartido/insignia-vuelo/insignia-vuelo';
import { PantallaFuerzaMayor, ResultadoFuerzaMayor } from '../../../core/modelos/fuerza-mayor';
import { RUTA_VUELOS_ADMIN } from '../../../core/rutas';
import { pesosDeDigitos } from './lote';

/**
 * Resultado de la cancelación por fuerza mayor (`HU12-V8`). Los correos salen después y en segundo
 * plano, por eso dice «Los correos se están enviando…» (conflicto aceptado en la spec §9).
 */
@Component({
  selector: 'app-resultado-fuerza-mayor',
  imports: [RouterLink, MatButton, MatIcon, InsigniaVuelo],
  templateUrl: './resultado-fuerza-mayor.html',
  styleUrl: './resultado-fuerza-mayor.scss',
})
export class ResultadoFuerzaMayorVista {
  readonly resultado = input.required<ResultadoFuerzaMayor>();
  readonly vuelo = input.required<PantallaFuerzaMayor['vuelo']>();

  protected readonly rutaLista = RUTA_VUELOS_ADMIN;
  protected readonly resueltos = computed(() => {
    const r = this.resultado();
    return r.reprogramados + r.reubicados + r.reintegrados;
  });
  protected readonly total = computed(() => pesosDeDigitos(this.resultado().totalReintegrado));

  constructor() {
    const anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => anfitrion.nativeElement.querySelector<HTMLElement>('h1')?.focus());
  }
}
