import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, Validators } from '@angular/forms';
import { CampoContrasena } from './campo-contrasena';

@Component({
  imports: [CampoContrasena],
  template: `<app-campo-contrasena [control]="control" idCampo="clave" etiqueta="Contraseña" />`,
})
class Anfitrion {
  control = new FormControl('', { nonNullable: true, validators: [Validators.required] });
}

describe('CampoContrasena', () => {
  let fixture: ComponentFixture<Anfitrion>;

  const el = () => fixture.nativeElement as HTMLElement;
  const entrada = () => el().querySelector<HTMLInputElement>('input') as HTMLInputElement;
  const boton = () => el().querySelector<HTMLButtonElement>('button') as HTMLButtonElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
  });

  it('asocia la etiqueta visible con el campo', () => {
    const etiqueta = el().querySelector('label') as HTMLLabelElement;
    expect(etiqueta.textContent?.trim()).toBe('Contraseña');
    expect(etiqueta.htmlFor).toBe('clave');
    expect(entrada().id).toBe('clave');
  });

  it('empieza oculta y el botón tiene nombre accesible', () => {
    expect(entrada().type).toBe('password');
    expect(boton().getAttribute('aria-label')).toBe('Mostrar contraseña');
    expect(boton().getAttribute('aria-pressed')).toBe('false');
  });

  it('el botón alterna entre mostrar y ocultar', async () => {
    boton().click();
    await fixture.whenStable();
    expect(entrada().type).toBe('text');
    expect(boton().getAttribute('aria-label')).toBe('Ocultar contraseña');
    expect(boton().getAttribute('aria-pressed')).toBe('true');

    boton().click();
    await fixture.whenStable();
    expect(entrada().type).toBe('password');
    expect(boton().getAttribute('aria-label')).toBe('Mostrar contraseña');
  });

  it('el botón no envía el formulario', () => {
    expect(boton().type).toBe('button');
  });

  it('muestra el error con icono cuando el control se tocó', async () => {
    fixture.componentInstance.control.markAsTouched();
    await fixture.whenStable();
    const error = el().querySelector('mat-error');
    expect(error?.textContent).toContain('Este campo es obligatorio.');
    expect(error?.querySelector('mat-icon')).toBeTruthy();
    expect(entrada().getAttribute('aria-describedby')).toContain(error?.id ?? 'sin-id');
  });

  it('sin tocar no muestra error', async () => {
    expect(el().querySelector('mat-error')).toBeNull();
  });
});
