import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDatepicker, MatDatepickerInput } from '@angular/material/datepicker';
import { AbrirCalendario } from './abrir-calendario';

@Component({
  imports: [
    ReactiveFormsModule,
    MatDatepicker,
    MatDatepickerInput,
    AbrirCalendario,
    MatNativeDateModule,
  ],
  template: `
    <form (submit)="enviado.set(enviado() + 1)">
      <input
        id="f"
        [formControl]="control"
        [matDatepicker]="selector"
        [appAbrirCalendario]="selector"
      />
      <mat-datepicker #selector />
    </form>
  `,
})
class Anfitrion {
  readonly control = new FormControl<Date | null>(null);
  readonly enviado = signal(0);
}

describe('AbrirCalendario', () => {
  function crear() {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#f') as HTMLInputElement;
    const selector = fixture.debugElement.children[0].children[1]
      .componentInstance as MatDatepicker<Date>;
    return { fixture, input, selector };
  }

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((e) => (e.innerHTML = ''));
  });

  it('deja el campo de solo lectura', () => {
    const { input } = crear();
    expect(input.readOnly).toBe(true);
  });

  it('abre el calendario con un clic', () => {
    const { input, selector, fixture } = crear();
    input.click();
    fixture.detectChanges();
    expect(selector.opened).toBe(true);
  });

  it('abre con Enter sin enviar el formulario', () => {
    const { input, selector, fixture } = crear();
    const evento = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true });
    input.dispatchEvent(evento);
    fixture.detectChanges();
    expect(evento.defaultPrevented).toBe(true);
    expect(selector.opened).toBe(true);
    expect(fixture.componentInstance.enviado()).toBe(0);
  });

  it('abre con Espacio', () => {
    const { input, selector, fixture } = crear();
    const evento = new KeyboardEvent('keydown', { key: ' ', cancelable: true, bubbles: true });
    input.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
    expect(selector.opened).toBe(true);
    fixture.detectChanges();
  });

  it('no abre si el campo está deshabilitado', () => {
    const { input, selector, fixture } = crear();
    fixture.componentInstance.control.disable();
    fixture.detectChanges();
    input.click();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(selector.opened).toBe(false);
  });
});
