import { Component, computed, input, model } from '@angular/core';
import { MatFormField } from '@angular/material/form-field';
import { MatOption, MatSelect, MatSelectChange } from '@angular/material/select';
import { destinoValidoDeBusqueda, destinosDeBusqueda } from '../../core/vuelos/ciudades-por-tipo';
import { Ciudad } from '../../core/modelos/vuelo';

/**
 * Origen y destino de la búsqueda (HU-14). Ambas listas empiezan con «Cualquier origen» /
 * «Cualquier destino» (valor vacío). El destino solo ofrece rutas válidas desde el origen y se
 * vacía si el origen cambia a uno desde el que ya no lo es. Lo usan el inicio y `/vuelos`.
 * No tiene diseño propio: sus dos campos se reparten en la rejilla del contenedor.
 */
@Component({
  selector: 'app-selector-ruta',
  imports: [MatFormField, MatSelect, MatOption],
  templateUrl: './selector-ruta.html',
  styleUrl: './selector-ruta.scss',
})
export class SelectorRuta {
  readonly ciudades = input.required<Ciudad[]>();
  /** Prefijo de los ids de los campos, para tener varios selectores en una página. */
  readonly prefijo = input('ruta');
  /** Id de la ciudad de origen; vacío = cualquiera. */
  readonly origen = model('');
  /** Id de la ciudad de destino; vacío = cualquiera. */
  readonly destino = model('');

  protected readonly destinos = computed(() =>
    destinosDeBusqueda(this.ciudades(), this.origen() || null),
  );

  protected elegirOrigen(cambio: MatSelectChange): void {
    const id = cambio.value as string;
    this.origen.set(id);
    if (
      this.destino() !== '' &&
      !destinoValidoDeBusqueda(this.ciudades(), id || null, this.destino())
    ) {
      this.destino.set('');
    }
  }

  protected elegirDestino(cambio: MatSelectChange): void {
    this.destino.set(cambio.value as string);
  }
}
