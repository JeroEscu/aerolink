import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { MENSAJE_CONTRASENA_ACTUALIZADA } from '../../core/sesion/recuperacion.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { MENSAJE_ENLACE_INVALIDO, RestablecerContrasena } from './restablecer-contrasena';

const URL_VERIFICAR = `${environment.apiUrl}/auth/restablecer-contrasena/verificar`;
const URL_RESTABLECER = `${environment.apiUrl}/auth/restablecer-contrasena`;
const ERROR_ENLACE = { codigo: 'ENLACE_INVALIDO', mensaje: MENSAJE_ENLACE_INVALIDO };

describe('RestablecerContrasena (HU-3.6 a 3.8)', () => {
  let fixture: ComponentFixture<RestablecerContrasena>;
  let http: HttpTestingController;
  let sesion: SesionService;
  let navegar: ReturnType<typeof vi.spyOn>;
  let navegarUrl: ReturnType<typeof vi.spyOn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
    el().querySelector<T>(selector);

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolver) => setTimeout(resolver, 0));
    await fixture.whenStable();
  }

  async function crear(token: string | null): Promise<void> {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(token === null ? {} : { token }) },
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionService);
    const router = TestBed.inject(Router);
    navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    navegarUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(RestablecerContrasena);
    await fixture.whenStable();
  }

  async function abrirValido(): Promise<void> {
    await crear('tok-123');
    http.expectOne(URL_VERIFICAR).flush({ valido: true });
    await asentar();
  }

  async function escribirYEnviar(contrasena: string): Promise<void> {
    const entrada = q<HTMLInputElement>('#contrasena') as HTMLInputElement;
    entrada.value = contrasena;
    entrada.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    q<HTMLButtonElement>('button[type="submit"]')?.click();
    await fixture.whenStable();
  }

  afterEach(() => {
    http.verify();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('al abrir', () => {
    it('verifica el token en el cuerpo y lo quita de la URL con replaceUrl', async () => {
      await crear('tok-123');
      const req = http.expectOne(URL_VERIFICAR);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ token: 'tok-123' });
      expect(navegar).toHaveBeenCalledWith([], { replaceUrl: true, queryParams: {} });
      expect(q('[role="status"]')?.textContent).toContain('Comprobando tu enlace');
      req.flush({ valido: true });
      await asentar();
      expect(q('form')).toBeTruthy();
      expect(el().querySelectorAll('h1').length).toBe(1);
      expect(document.activeElement).toBe(q('h1'));
    });

    it('HU-3.8: un enlace inválido avisa y ofrece solicitar uno nuevo, sin formulario', async () => {
      await crear('tok-viejo');
      http.expectOne(URL_VERIFICAR).flush(ERROR_ENLACE, { status: 400, statusText: 'Bad Request' });
      await asentar();
      expect(q('form')).toBeNull();
      expect(q('app-aviso.aviso--error')?.textContent).toContain(MENSAJE_ENLACE_INVALIDO);
      const enlace = q<HTMLAnchorElement>('a.mat-mdc-unelevated-button');
      expect(enlace?.textContent).toContain('Solicitar un enlace nuevo');
      expect(enlace?.getAttribute('href')).toBe('/recuperar-contrasena');
    });

    it('HU-3.8: sin token en la URL no llama al servidor y muestra el enlace inválido', async () => {
      await crear(null);
      http.expectNone(URL_VERIFICAR);
      expect(navegar).not.toHaveBeenCalled();
      expect(q('app-aviso.aviso--error')?.textContent).toContain(MENSAJE_ENLACE_INVALIDO);
      expect(q('a[href="/recuperar-contrasena"]')).toBeTruthy();
    });

    it('si no se puede comprobar (sin conexión) ofrece reintentar, no pedir otro enlace', async () => {
      await crear('tok-123');
      http.expectOne(URL_VERIFICAR).error(new ProgressEvent('error'));
      await asentar();
      expect(q('app-aviso.aviso--error')?.textContent).toContain(
        'No hay conexión con el servidor.',
      );
      expect(q('a[href="/recuperar-contrasena"]')).toBeNull();
      q<HTMLButtonElement>('button[type="button"]')?.click();
      await fixture.whenStable();
      http.expectOne(URL_VERIFICAR).flush({ valido: true });
      await asentar();
      expect(q('form')).toBeTruthy();
    });
  });

  describe('envío', () => {
    it('HU-3.7: una contraseña sin el formato no se envía y muestra el error', async () => {
      await abrirValido();
      await escribirYEnviar('corta');
      http.expectNone(URL_RESTABLECER);
      expect(q('mat-error')?.textContent).toContain('La contraseña debe tener de 8 a 64');
      expect(document.activeElement?.id).toBe('contrasena');
    });

    it('HU-3.7: el 400 del servidor se muestra bajo el campo y el formulario sigue', async () => {
      await abrirValido();
      await escribirYEnviar('Abc12345!');
      http.expectOne(URL_RESTABLECER).flush(
        {
          codigo: 'VALIDACION',
          mensaje: 'Revisa los datos.',
          errores: [{ campo: 'contrasena', mensaje: 'La contraseña no cumple el formato.' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await asentar();
      expect(q('mat-error')?.textContent).toContain('La contraseña no cumple el formato.');
      expect(q('form')).toBeTruthy();
      expect(navegarUrl).not.toHaveBeenCalled();
    });

    it('HU-3.6: guarda la contraseña y lleva al inicio de sesión con aviso de éxito, sin sesión', async () => {
      await abrirValido();
      await escribirYEnviar('Abc12345!');
      const req = http.expectOne(URL_RESTABLECER);
      expect(req.request.body).toEqual({ token: 'tok-123', contrasena: 'Abc12345!' });
      req.flush({ mensaje: MENSAJE_CONTRASENA_ACTUALIZADA });
      await asentar();
      expect(sesion.avisoExito()).toBe(MENSAJE_CONTRASENA_ACTUALIZADA);
      expect(navegarUrl).toHaveBeenCalledWith('/iniciar-sesion');
      expect(sesion.token()).toBeNull();
      expect(localStorage.getItem('aerolink_token')).toBeNull();
    });

    it('HU-3.8: si el enlace venció al enviar, avisa y ofrece solicitar uno nuevo', async () => {
      await abrirValido();
      await escribirYEnviar('Abc12345!');
      http
        .expectOne(URL_RESTABLECER)
        .flush(ERROR_ENLACE, { status: 400, statusText: 'Bad Request' });
      await asentar();
      expect(q('app-aviso.aviso--error')?.textContent).toContain(MENSAJE_ENLACE_INVALIDO);
      expect(q('app-aviso a')?.getAttribute('href')).toBe('/recuperar-contrasena');
      expect(navegarUrl).not.toHaveBeenCalled();
    });

    it('mientras envía, el botón se deshabilita y muestra el spinner', async () => {
      await abrirValido();
      await escribirYEnviar('Abc12345!');
      expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
      expect(q('button[type="submit"] mat-spinner')).toBeTruthy();
      http.expectOne(URL_RESTABLECER).flush({}, { status: 500, statusText: 'Error' });
      await asentar();
      expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
    });
  });
});
