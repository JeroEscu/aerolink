import { Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

/**
 * Marco de las pantallas de acceso: en escritorio, dos paneles (marca a la
 * izquierda, formulario a la derecha); en móvil, el logotipo arriba y solo el formulario.
 */
@Component({
  selector: 'app-acceso-layout',
  imports: [MatIcon],
  templateUrl: './acceso-layout.html',
  styleUrl: './acceso-layout.scss',
})
export class AccesoLayout {
  readonly titular = input.required<string>();
  readonly texto = input.required<string>();
}
