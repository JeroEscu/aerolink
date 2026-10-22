import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Cuenta } from './cuenta';

describe('Cuenta (HU-4.8)', () => {
  let fixture: ComponentFixture<Cuenta>;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(Cuenta);
    await fixture.whenStable();
  });

  it('muestra solo el título «Mi cuenta» y la tarjeta «Contraseña»', () => {
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(el().querySelector('h1')?.textContent).toContain('Mi cuenta');
    expect(el().querySelectorAll('app-tarjeta-contrasena').length).toBe(1);
    expect(el().querySelector('app-tarjeta-contrasena h2')?.textContent).toContain('Contraseña');
  });

  it('no tiene datos personales, foto ni suscripción', () => {
    expect(el().querySelector('app-avatar, input, mat-slide-toggle, form')).toBeNull();
    const texto = el().textContent ?? '';
    for (const palabra of ['Nombres', 'Apellidos', 'Correo', 'imagen', 'Suscripción']) {
      expect(texto).not.toContain(palabra);
    }
  });
});
