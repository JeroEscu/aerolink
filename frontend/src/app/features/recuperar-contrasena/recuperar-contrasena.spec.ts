import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { ApiTurnstile, OpcionesTurnstile } from '../../compartido/captcha-turnstile/turnstile';
import { MENSAJE_SOLICITUD_ENVIADA } from '../../core/sesion/recuperacion.service';
import { MENSAJE_COMPLETAR_CAPTCHA, RecuperarContrasena } from './recuperar-contrasena';

const URL = `${environment.apiUrl}/auth/recuperar-contrasena`;

describe('RecuperarContrasena (HU-3)', () => {
  let fixture: ComponentFixture<RecuperarContrasena>;
  let http: HttpTestingController;
  let opcionesCaptcha: OpcionesTurnstile[];
  let api: ApiTurnstile;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
    el().querySelector<T>(selector);

  async function escribir(valor: string): Promise<void> {
    const entrada = q<HTMLInputElement>('#correo') as HTMLInputElement;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolver) => setTimeout(resolver, 0));
    await fixture.whenStable();
  }

  const resolverCaptcha = (token = 'token-captcha') =>
    opcionesCaptcha[opcionesCaptcha.length - 1].callback?.(token);

  async function enviar(): Promise<void> {
    q<HTMLButtonElement>('button[type="submit"]')?.click();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    opcionesCaptcha = [];
    api = {
      render: vi.fn((_c: HTMLElement, o: OpcionesTurnstile) => {
        opcionesCaptcha.push(o);
        return `widget-${opcionesCaptcha.length}`;
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    window.turnstile = api;
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RecuperarContrasena);
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    delete window.turnstile;
    vi.restoreAllMocks();
  });

  it('muestra un solo h1 y los textos del mockup', () => {
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(q('h1')?.textContent).toContain('Recuperar contraseña');
    expect(el().textContent).toContain('Escribe el correo de tu cuenta y te enviaremos un enlace.');
    expect(el().textContent).toContain('Correo electrónico registrado');
    expect(q('button[type="submit"]')?.textContent).toContain('Enviar enlace de recuperación');
    expect(q('a[href="/iniciar-sesion"]')?.textContent).toContain('Inicia sesión');
  });

  it('con el correo vacío o mal escrito no envía y lleva el foco al campo', async () => {
    await enviar();
    http.expectNone(URL);
    expect(q('mat-error')?.textContent).toContain('Este campo es obligatorio.');
    expect(el().textContent).toContain(MENSAJE_COMPLETAR_CAPTCHA);
    expect(document.activeElement?.id).toBe('correo');

    await escribir('no-es-un-correo');
    resolverCaptcha();
    await enviar();
    http.expectNone(URL);
    expect(q('mat-error')?.textContent).toContain('El correo no tiene un formato válido.');
  });

  it('con el correo pero sin CAPTCHA no envía', async () => {
    await escribir('camila@correo.com');
    await enviar();
    http.expectNone(URL);
    expect(el().textContent).toContain(MENSAJE_COMPLETAR_CAPTCHA);
  });

  it('HU-3.1 y 3.2: envía con el CAPTCHA y el mensaje neutro reemplaza el formulario', async () => {
    await escribir('  camila@correo.com ');
    resolverCaptcha();
    await enviar();
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ correo: 'camila@correo.com' });
    expect(req.request.headers.get('X-Turnstile-Token')).toBe('token-captcha');
    req.flush({ mensaje: MENSAJE_SOLICITUD_ENVIADA });
    await asentar();

    expect(q('form')).toBeNull();
    expect(q('app-aviso.aviso--informacion')?.textContent).toContain(MENSAJE_SOLICITUD_ENVIADA);
    expect(q('a[href="/iniciar-sesion"]')?.textContent).toContain('Volver a iniciar sesión');
    // El foco pasa al resultado: el botón que lo tenía ya no existe.
    expect(document.activeElement?.classList.contains('resultado')).toBe(true);
  });

  it('HU-3.3: un CAPTCHA rechazado muestra el error, reinicia el CAPTCHA y conserva el formulario', async () => {
    await escribir('camila@correo.com');
    resolverCaptcha();
    await enviar();
    http
      .expectOne(URL)
      .flush(
        { codigo: 'CAPTCHA_INVALIDO', mensaje: 'La verificación de seguridad no es válida.' },
        { status: 400, statusText: 'Bad Request' },
      );
    await asentar();
    expect(api.reset).toHaveBeenCalledTimes(1);
    expect(q('app-aviso.aviso--error')?.textContent).toContain(
      'La verificación de seguridad no es válida.',
    );
    expect(q('form')).toBeTruthy();
    expect(q<HTMLInputElement>('#correo')?.value).toBe('camila@correo.com');
    expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);

    // Sin CAPTCHA nuevo no se puede reenviar.
    await enviar();
    http.expectNone(URL);
  });

  it('un error de formato del servidor se muestra bajo el campo', async () => {
    await escribir('camila@correo.com');
    resolverCaptcha();
    await enviar();
    http.expectOne(URL).flush(
      {
        codigo: 'VALIDACION',
        mensaje: 'Revisa los datos.',
        errores: [{ campo: 'correo', mensaje: 'El correo no es válido.' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await asentar();
    expect(q('mat-error')?.textContent).toContain('El correo no es válido.');
    expect(q('app-aviso')).toBeNull();
  });

  it('sin conexión muestra el mensaje en español', async () => {
    await escribir('camila@correo.com');
    resolverCaptcha();
    await enviar();
    http.expectOne(URL).error(new ProgressEvent('error'));
    await asentar();
    expect(q('app-aviso.aviso--error')?.textContent).toContain('No hay conexión con el servidor.');
  });

  it('mientras envía, el botón se deshabilita y muestra el spinner', async () => {
    await escribir('camila@correo.com');
    resolverCaptcha();
    await enviar();
    expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    expect(q('button[type="submit"] mat-spinner')).toBeTruthy();
    http.expectOne(URL).flush({}, { status: 500, statusText: 'Error' });
    await asentar();
    expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
  });
});
