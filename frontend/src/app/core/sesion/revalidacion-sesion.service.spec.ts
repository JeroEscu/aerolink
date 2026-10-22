import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { UsuarioActual } from '../modelos/usuario';
import { autenticacionInterceptor } from './autenticacion.interceptor';
import { MS_ENTRE_REVALIDACIONES, RevalidacionSesionService } from './revalidacion-sesion.service';
import { SesionService } from './sesion.service';

const URL_YO = `${environment.apiUrl}/usuarios/yo`;

@Component({ template: 'página' })
class Pagina {}

const admin: UsuarioActual = {
  id: 'u1',
  usuario: 'ana.p',
  correo: 'ana@correo.com',
  tipo: 'ADMINISTRADOR',
  estado: 'ACTIVO',
  nombres: 'Ana',
  apellidos: 'Pérez',
  imagenPerfil: null,
};

describe('RevalidacionSesionService', () => {
  let controlador: HttpTestingController;
  let sesion: SesionService;
  let router: Router;
  let ahora: number;

  function visibilidad(estado: 'visible' | 'hidden'): void {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(estado);
    document.dispatchEvent(new Event('visibilitychange'));
  }

  async function navegar(url: string): Promise<void> {
    await router.navigateByUrl(url);
  }

  beforeEach(() => {
    localStorage.clear();
    ahora = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => ahora);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: Pagina },
          { path: 'a', component: Pagina },
          { path: 'b', component: Pagina },
          { path: 'iniciar-sesion', component: Pagina },
        ]),
        provideHttpClient(withInterceptors([autenticacionInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    controlador = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionService);
    router = TestBed.inject(Router);
    TestBed.inject(RevalidacionSesionService);
  });

  afterEach(() => {
    controlador.verify();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('en cada NavigationEnd con token pide /usuarios/yo y actualiza el usuario', async () => {
    sesion.guardarToken('abc');
    await navegar('/a');
    const req = controlador.expectOne(URL_YO);
    expect(req.request.headers.get('Authorization')).toBe('Bearer abc');
    req.flush({ ...admin, nombres: 'Ana María' });
    await Promise.resolve();
    await vi.waitFor(() => expect(sesion.usuario()?.nombres).toBe('Ana María'));
  });

  it('sin token no pide nada', async () => {
    await navegar('/a');
    controlador.expectNone(URL_YO);
    visibilidad('visible');
    controlador.expectNone(URL_YO);
  });

  it('al volver a la pestaña (visible) pide /usuarios/yo; al ocultarla, no', async () => {
    sesion.guardarToken('abc');
    visibilidad('hidden');
    controlador.expectNone(URL_YO);
    visibilidad('visible');
    controlador.expectOne(URL_YO).flush(admin);
  });

  it('no duplica la petición mientras otra sigue en curso', async () => {
    sesion.guardarToken('abc');
    visibilidad('visible');
    ahora += MS_ENTRE_REVALIDACIONES + 1;
    visibilidad('visible');
    controlador.expectOne(URL_YO).flush(admin);
  });

  it('como máximo una cada 2 segundos', async () => {
    sesion.guardarToken('abc');
    visibilidad('visible');
    controlador.expectOne(URL_YO).flush(admin);
    await vi.waitFor(() => expect(sesion.usuario()).not.toBeNull());

    ahora += MS_ENTRE_REVALIDACIONES - 1;
    visibilidad('visible');
    controlador.expectNone(URL_YO);

    ahora += 2;
    visibilidad('visible');
    controlador.expectOne(URL_YO).flush(admin);
  });

  it('HU-8.4: un 401 CUENTA_NO_DISPONIBLE cierra la sesión con ese motivo', async () => {
    const navegarA = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    sesion.guardarToken('abc');
    sesion.usuario.set(admin);
    visibilidad('visible');
    controlador
      .expectOne(URL_YO)
      .flush(
        { codigo: 'CUENTA_NO_DISPONIBLE', mensaje: 'Tu cuenta no está disponible.' },
        { status: 401, statusText: 'Unauthorized' },
      );
    await vi.waitFor(() => expect(sesion.token()).toBeNull());
    expect(sesion.motivoCierre()).toBe('cuenta-no-disponible');
    expect(sesion.usuario()).toBeNull();
    expect(navegarA).toHaveBeenCalledWith('/iniciar-sesion');
  });

  it('un error de red se ignora: la sesión sigue y se puede volver a intentar', async () => {
    sesion.guardarToken('abc');
    sesion.usuario.set(admin);
    visibilidad('visible');
    controlador.expectOne(URL_YO).error(new ProgressEvent('error'));
    await new Promise((resolver) => setTimeout(resolver, 0));
    expect(sesion.token()).toBe('abc');
    expect(sesion.usuario()).toEqual(admin);

    ahora += MS_ENTRE_REVALIDACIONES + 1;
    visibilidad('visible');
    controlador.expectOne(URL_YO).flush(admin);
  });
});
