import { Component, inject } from '@angular/core';
import { EspacioBurbujasService } from '../../core/burbujas/espacio-burbujas.service';

/**
 * Contenedor de las burbujas flotantes (`AP4-V2`): fijo abajo a la derecha, en columna. Recibe las
 * burbujas por proyección (la de mensajes en la 024; la del chatbot, debajo, en la 025) y sube la
 * distancia que publican las barras fijas de la pantalla (`appAccionFija`).
 */
@Component({
  selector: 'app-burbujas',
  template: '<ng-content />',
  styleUrl: './burbujas.scss',
  host: { '[style.--alto-accion-fija.px]': 'espacio.altoAccionFija()' },
})
export class Burbujas {
  protected readonly espacio = inject(EspacioBurbujasService);
}
