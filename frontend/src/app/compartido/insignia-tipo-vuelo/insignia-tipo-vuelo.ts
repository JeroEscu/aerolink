import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { TipoVuelo } from '../../core/modelos/vuelo';

/** Insignia de tipo de vuelo: «Nacional» o «Internacional», con icono de avión. No es interactiva. */
@Component({
  selector: 'app-insignia-tipo-vuelo',
  imports: [MatIcon],
  templateUrl: './insignia-tipo-vuelo.html',
  styleUrl: './insignia-tipo-vuelo.scss',
})
export class InsigniaTipoVuelo {
  readonly tipo = input.required<TipoVuelo>();
  protected readonly texto = computed(() =>
    this.tipo() === 'NACIONAL' ? 'Nacional' : 'Internacional',
  );
}
