import { Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

/** La silla de un viajero como «14C» en 700, con icono de silla y nombre accesible «Silla 14C». */
@Component({
  selector: 'app-chip-silla',
  imports: [MatIcon],
  template: `<mat-icon fontSet="material-symbols-outlined" aria-hidden="true">event_seat</mat-icon
    ><span class="solo-lectores">Silla </span>{{ silla() }}`,
  styleUrl: './chip-silla.scss',
})
export class ChipSilla {
  readonly silla = input.required<string>();
}
