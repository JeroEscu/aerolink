import { Component } from '@angular/core';
import { Aviso } from '../../../compartido/aviso/aviso';

/** Texto del 403 `MENOR_DE_EDAD` de la API (J5, O4). */
export const MENSAJE_MENOR_BILLETERA =
  'Debes ser mayor de edad para registrar tarjetas y recargar saldo.';

/**
 * Aviso de Información del cliente menor de edad (clarificación 1 de la 016): lo comparten las
 * tres pantallas de la billetera. No hay mockup propio.
 */
@Component({
  selector: 'app-aviso-menor',
  imports: [Aviso],
  template: `
    <app-aviso tipo="informacion">
      <strong class="titulo">Billetera solo para mayores de edad.</strong>
      {{ mensaje }}
    </app-aviso>
  `,
  styles: `
    :host {
      display: block;
      max-width: 720px;
    }

    .titulo {
      display: block;
    }
  `,
})
export class AvisoMenor {
  protected readonly mensaje = MENSAJE_MENOR_BILLETERA;
}
