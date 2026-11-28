import { Component, input } from '@angular/core';
import { BotonPasabordo } from '../boton-pasabordo/boton-pasabordo';
import { ChipSilla } from '../chip-silla/chip-silla';
import { EstadoInsigniaCheckin, InsigniaCheckin } from '../insignia-checkin/insignia-checkin';

/**
 * El check-in de un viajero en una fila (`HU23-V3`, `V7`, `V14`): insignia «Check-in hecho» o
 * «Check-in pendiente», su silla («14C») y, si ya lo hizo, «Descargar pasabordo». Cada pantalla
 * le da la función que pide el PDF (con el token del check-in o con la sesión del comprador).
 */
@Component({
  selector: 'app-estado-checkin-viajero',
  imports: [BotonPasabordo, ChipSilla, InsigniaCheckin],
  template: `
    <app-insignia-checkin [estado]="estado()" />
    @if (silla(); as s) {
      <app-chip-silla [silla]="s" />
    }
    @if (descarga(); as d) {
      <app-boton-pasabordo
        [descarga]="d"
        [nombreArchivo]="nombreArchivo()"
        [nombreViajero]="nombreViajero()"
      />
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      margin-left: auto;
    }
  `,
})
export class EstadoCheckinViajero {
  readonly estado = input.required<EstadoInsigniaCheckin>();
  readonly silla = input<string | null>(null);
  /** Pide el PDF; nulo si no hay pasabordo que descargar (check-in pendiente) */
  readonly descarga = input<(() => Promise<Blob>) | null>(null);
  readonly nombreArchivo = input('');
  readonly nombreViajero = input('');
}
