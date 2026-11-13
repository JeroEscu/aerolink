import { Directive, inject, input } from '@angular/core';
import { MatDatepicker } from '@angular/material/datepicker';
import { MatInput } from '@angular/material/input';

/**
 * Campo de fecha que solo se cambia con el calendario: queda de solo lectura y lo abre con clic,
 * Enter o Espacio. Enter no envía el formulario. Si el campo está deshabilitado no hace nada.
 * Uso: `<input [matDatepicker]="selector" [appAbrirCalendario]="selector" />`.
 */
@Directive({
  selector: 'input[appAbrirCalendario]',
  host: {
    readonly: '',
    '(click)': 'abrir()',
    '(keydown.enter)': 'abrirConTecla($event)',
    '(keydown.space)': 'abrirConTecla($event)',
  },
})
export class AbrirCalendario {
  constructor() {
    // `MatInput` enlaza la propiedad `readonly` y pisaría el atributo estático.
    const campo = inject(MatInput, { optional: true, self: true });
    if (campo) {
      campo.readonly = true;
    }
  }

  readonly selector = input.required<MatDatepicker<Date>>({ alias: 'appAbrirCalendario' });

  protected abrir(): void {
    const selector = this.selector();
    if (!selector.disabled && !selector.opened) {
      selector.open();
    }
  }

  protected abrirConTecla(evento: Event): void {
    evento.preventDefault();
    this.abrir();
  }
}
