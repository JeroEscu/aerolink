import { Component, input, signal } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

/** Imagen de un vuelo con proporción fija. Si no carga, muestra un marcador con icono. */
@Component({
  selector: 'app-imagen-vuelo',
  imports: [MatIcon],
  templateUrl: './imagen-vuelo.html',
  styleUrl: './imagen-vuelo.scss',
})
export class ImagenVuelo {
  readonly url = input.required<string>();
  /** Texto alternativo; vacío si la imagen es decorativa. */
  readonly alt = input('');

  protected readonly fallo = signal(false);
}
