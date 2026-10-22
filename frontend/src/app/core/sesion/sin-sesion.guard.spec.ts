import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { UsuarioActual } from '../modelos/usuario';
import { SesionService } from './sesion.service';
import { sinSesionGuard } from './sin-sesion.guard';

const base: UsuarioActual = {
  id: 'u1',
  usuario: 'ana.p',
  correo: 'ana@correo.com',
  tipo: 'CLIENTE',
  estado: 'ACTIVO',
  nombres: 'Ana',
  apellidos: 'Pérez',
  imagenPerfil: null,
};

describe('sinSesionGuard', () => {
  let sesion: SesionService;

  function ejecutar(): boolean | UrlTree {
    return TestBed.runInInjectionContext(() => sinSesionGuard({} as never, {} as never)) as
      boolean | UrlTree;
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    sesion = TestBed.inject(SesionService);
  });

  afterEach(() => localStorage.clear());

  it('sin sesión deja pasar', () => {
    expect(ejecutar()).toBe(true);
  });

  it.each([
    ['cliente', {}, '/cliente'],
    ['administrador', { tipo: 'ADMINISTRADOR' }, '/panel-administrador'],
    ['root', { tipo: 'ROOT' }, '/administradores'],
    [
      'administrador pendiente',
      { tipo: 'ADMINISTRADOR', estado: 'PENDIENTE_REGISTRO', usuario: null },
      '/completar-registro',
    ],
  ] as const)('%s con sesión va a la página de su rol', (_nombre, parcial, destino) => {
    sesion.usuario.set({ ...base, ...parcial } as UsuarioActual);
    const resultado = ejecutar();
    expect(resultado).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(resultado as UrlTree)).toBe(destino);
  });
});
