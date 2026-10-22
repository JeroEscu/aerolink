import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { RUTA_INICIAR_SESION } from '../rutas';
import { autenticacionInterceptor } from './autenticacion.interceptor';
import { CLAVE_TOKEN, SesionService } from './sesion.service';

describe('autenticacionInterceptor', () => {
  let http: HttpClient;
  let controlador: HttpTestingController;
  let sesion: SesionService;
  let router: Router;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([autenticacionInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    controlador = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionService);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    controlador.verify();
    localStorage.clear();
  });

  it('agrega el Bearer a las peticiones a apiUrl', () => {
    sesion.guardarToken('abc');
    http.get(`${environment.apiUrl}/usuarios/yo`).subscribe();
    const req = controlador.expectOne(`${environment.apiUrl}/usuarios/yo`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer abc');
    req.flush({});
  });

  it('no agrega el Bearer a otros dominios', () => {
    sesion.guardarToken('abc');
    http.get('https://otro-dominio.example/datos').subscribe();
    const req = controlador.expectOne('https://otro-dominio.example/datos');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('no agrega el Bearer a un dominio que solo empieza igual que apiUrl', () => {
    sesion.guardarToken('abc');
    const url = `${environment.apiUrl}.malo.example/x`;
    http.get(url).subscribe();
    const req = controlador.expectOne(url);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('sin sesión no manda la cabecera', () => {
    http.get(`${environment.apiUrl}/salud`).subscribe();
    const req = controlador.expectOne(`${environment.apiUrl}/salud`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('un 401 borra la sesión y navega a iniciar sesión', () => {
    const navegar = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    sesion.guardarToken('abc');
    let fallo = false;
    http.get(`${environment.apiUrl}/usuarios/yo`).subscribe({ error: () => (fallo = true) });
    controlador
      .expectOne(`${environment.apiUrl}/usuarios/yo`)
      .flush({ codigo: 'NO_AUTENTICADO' }, { status: 401, statusText: 'Unauthorized' });

    expect(fallo).toBe(true);
    expect(sesion.token()).toBeNull();
    expect(localStorage.getItem(CLAVE_TOKEN)).toBeNull();
    expect(navegar).toHaveBeenCalledWith(RUTA_INICIAR_SESION);
  });

  it('HU-8.4: un 401 CUENTA_NO_DISPONIBLE cierra la sesión con ese motivo', () => {
    const navegar = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    sesion.guardarToken('abc');
    http.get(`${environment.apiUrl}/usuarios/yo`).subscribe({ error: () => undefined });
    controlador
      .expectOne(`${environment.apiUrl}/usuarios/yo`)
      .flush(
        { codigo: 'CUENTA_NO_DISPONIBLE', mensaje: 'Tu cuenta no está disponible.' },
        { status: 401, statusText: 'Unauthorized' },
      );
    expect(sesion.motivoCierre()).toBe('cuenta-no-disponible');
    expect(sesion.token()).toBeNull();
    expect(navegar).toHaveBeenCalledWith(RUTA_INICIAR_SESION);
  });

  it('un 401 con otro código deja el motivo «manual»', () => {
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    sesion.guardarToken('abc');
    http.get(`${environment.apiUrl}/usuarios/yo`).subscribe({ error: () => undefined });
    controlador
      .expectOne(`${environment.apiUrl}/usuarios/yo`)
      .flush({ codigo: 'NO_AUTENTICADO' }, { status: 401, statusText: 'Unauthorized' });
    expect(sesion.motivoCierre()).toBe('manual');
  });

  it('un 401 sin sesión (credenciales malas) no navega', () => {
    const navegar = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    http
      .post(`${environment.apiUrl}/auth/iniciar-sesion`, {})
      .subscribe({ error: () => undefined });
    controlador
      .expectOne(`${environment.apiUrl}/auth/iniciar-sesion`)
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(navegar).not.toHaveBeenCalled();
  });
});
