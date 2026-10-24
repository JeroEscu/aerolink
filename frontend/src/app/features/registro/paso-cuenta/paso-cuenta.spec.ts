import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ErroresServidor } from '../../../core/formularios/errores-servidor';
import { crearGrupoCuenta, GrupoCuenta } from '../formularios-registro';
import { PasoCuenta } from './paso-cuenta';

@Component({
  imports: [PasoCuenta],
  template: `<app-paso-cuenta [grupo]="grupo" />`,
})
class Anfitrion {
  grupo: GrupoCuenta = crearGrupoCuenta(new ErroresServidor());
}

describe('PasoCuenta (paso 3)', () => {
  let fixture: ComponentFixture<Anfitrion>;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
  });

  it('HU-1.7: avisa junto al correo, como advertencia, que no podrá cambiarse', () => {
    const aviso = el().querySelector('app-aviso');
    expect(aviso?.classList).toContain('aviso--aviso');
    expect(aviso?.classList).not.toContain('aviso--informacion');
    expect(aviso?.textContent).toContain(
      'Revisa bien tu correo: no podrás cambiarlo después de completar el registro.',
    );
    expect(aviso?.querySelector('mat-icon')?.textContent).toContain('warning');
  });

  it('el aviso describe al campo del correo (aria-describedby)', () => {
    const aviso = el().querySelector('app-aviso');
    const correo = el().querySelector('#correo');
    expect(aviso?.id).toBe('correo-aviso');
    expect(correo?.getAttribute('aria-describedby')).toBe('correo-aviso');
  });
});
