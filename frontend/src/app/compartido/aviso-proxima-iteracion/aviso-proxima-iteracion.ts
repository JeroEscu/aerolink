import { Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

/** Aviso informativo: la función llega en la siguiente iteración. */
@Component({
  selector: 'app-aviso-proxima-iteracion',
  imports: [MatIcon],
  templateUrl: './aviso-proxima-iteracion.html',
  styleUrl: './aviso-proxima-iteracion.scss',
})
export class AvisoProximaIteracion {
  readonly texto = input.required<string>();
}
