import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { UsuarioActual } from '../../core/modelos/usuario';
import { SesionService } from '../../core/sesion/sesion.service';
import { Inicio } from './inicio';

const cliente: UsuarioActual = {
  id: 'u1',
  usuario: 'ana.p',
  correo: 'ana@correo.com',
  tipo: 'CLIENTE',
  estado: 'ACTIVO',
  nombres: 'Ana',
  apellidos: 'Pérez',
  imagenPerfil: null,
};

describe('Inicio', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => localStorage.clear());

  it('muestra el titular de la portada con un único h1', async () => {
    const fixture = TestBed.createComponent(Inicio);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('h1').length).toBe(1);
    expect(el.querySelector('h1')?.textContent).toContain('Vuela mejor.');
  });

  it('visitante: «Registrarse como cliente» e «Iniciar sesión» enlazan a sus pantallas', async () => {
    const fixture = TestBed.createComponent(Inicio);
    await fixture.whenStable();
    const enlaces = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>(
        '.portada__acciones a',
      ),
    );
    expect(enlaces.map((a) => a.textContent?.trim())).toEqual([
      'Registrarse como cliente',
      'Iniciar sesión',
    ]);
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(['/registro', '/iniciar-sesion']);
  });

  it('con sesión no ofrece registrarse ni iniciar sesión', async () => {
    TestBed.inject(SesionService).usuario.set(cliente);
    const fixture = TestBed.createComponent(Inicio);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.portada__acciones')).toBeNull();
  });
});
