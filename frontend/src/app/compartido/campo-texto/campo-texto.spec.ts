import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { obligatorioSinEspacios } from '../../core/formularios/validadores';
import { CampoTexto } from './campo-texto';

@Component({
  imports: [CampoTexto],
  template: `<app-campo-texto
    [control]="control"
    idCampo="usuario"
    etiqueta="Usuario"
    ayuda="Ayuda del campo."
    [maxlength]="30"
  />`,
})
class Anfitrion {
  control = new FormControl('', { nonNullable: true, validators: [obligatorioSinEspacios] });
}

describe('CampoTexto', () => {
  let fixture: ComponentFixture<Anfitrion>;

  const el = () => fixture.nativeElement as HTMLElement;
  const entrada = () => el().querySelector<HTMLInputElement>('input') as HTMLInputElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
  });

  it('etiqueta fija encima, asociada al campo, con ayuda enlazada', () => {
    const etiqueta = el().querySelector('label') as HTMLLabelElement;
    expect(etiqueta.textContent?.trim()).toBe('Usuario');
    expect(etiqueta.htmlFor).toBe('usuario');
    expect(entrada().id).toBe('usuario');
    expect(entrada().maxLength).toBe(30);
    expect(entrada().getAttribute('aria-describedby')).toContain('usuario-ayuda');
    expect(el().querySelector('#usuario-ayuda')?.textContent).toContain('Ayuda del campo.');
  });

  it('escribe en el control', async () => {
    entrada().value = 'ana';
    entrada().dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(fixture.componentInstance.control.value).toBe('ana');
  });

  it('muestra el error con icono solo cuando el control se tocó', async () => {
    expect(el().querySelector('mat-error')).toBeNull();
    fixture.componentInstance.control.markAsTouched();
    await fixture.whenStable();
    const error = el().querySelector('mat-error');
    expect(error?.textContent).toContain('Este campo es obligatorio.');
    expect(error?.querySelector('mat-icon')).toBeTruthy();
  });

  it('muestra el error del servidor y desaparece al corregir el valor', async () => {
    const control = fixture.componentInstance.control;
    control.setValue('ana');
    control.setErrors({ servidor: { mensaje: 'Ese usuario ya existe.' } });
    control.markAsTouched();
    await fixture.whenStable();
    expect(el().querySelector('mat-error')?.textContent).toContain('Ese usuario ya existe.');

    control.setValue('ana2');
    await fixture.whenStable();
    expect(el().querySelector('mat-error')).toBeNull();
  });
});
