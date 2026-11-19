import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { ApiTurnstile, OpcionesTurnstile } from '../../compartido/captcha-turnstile/turnstile';
import { SesionService } from '../../core/sesion/sesion.service';
import {
  IniciarSesion,
  MENSAJE_CIERRE_INACTIVIDAD,
  MENSAJE_COMPLETAR_CAPTCHA,
} from './iniciar-sesion';

const URL_LOGIN = `${environment.apiUrl}/auth/iniciar-sesion`;

const usuario = (tipo: string, estado = 'ACTIVO') => ({
  id: 'u1',
  usuario: 'camila.rojas',
  correo: 'camila@correo.com',
  tipo,
  estado,
});

describe('IniciarSesion (HU-2)', () => {
  let fixture: ComponentFixture<IniciarSesion>;
  let http: HttpTestingController;
  let sesion: SesionService;
  let navegar: ReturnType<typeof vi.spyOn>;
  let opcionesCaptcha: OpcionesTurnstile[];
  let api: ApiTurnstile;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
    el().querySelector<T>(selector);

  async function escribir(selector: string, valor: string): Promise<void> {
    const entrada = q<HTMLInputElement>(selector) as HTMLInputElement;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolver) => setTimeout(resolver, 0));
    await fixture.whenStable();
  }

  function resolverCaptcha(token = 'token-captcha'): void {
    opcionesCaptcha[opcionesCaptcha.length - 1].callback?.(token);
  }

  async function enviar(): Promise<void> {
    q<HTMLButtonElement>('button[type="submit"]')?.click();
    await fixture.whenStable();
  }

  async function llenarYEnviar(): Promise<void> {
    await escribir('#identificador', '  Camila.Rojas ');
    await escribir('#contrasena', 'Abc12345!');
    resolverCaptcha();
    await enviar();
  }

  async function crear(
    motivo: 'manual' | 'inactividad' | 'cuenta-no-disponible' | null = null,
  ): Promise<void> {
    localStorage.clear();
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
    sesion = TestBed.inject(SesionService);
    sesion.motivoCierre.set(motivo);
    navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(IniciarSesion);
    await fixture.whenStable();
  }

  afterEach(() => {
    http.verify();
    delete window.turnstile;
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('pantalla', () => {
    beforeEach(() => crear());

    it('muestra un solo h1 y los textos del mockup', () => {
      expect(el().querySelectorAll('h1').length).toBe(1);
      expect(q('h1')?.textContent).toContain('Bienvenido de nuevo');
      expect(el().textContent).toContain('Ingresa con tu usuario o tu correo electrónico.');
      expect(el().textContent).toContain('Usuario o correo electrónico');
      expect(q('a[href="/recuperar-contrasena"]')?.textContent).toContain(
        '¿Olvidaste tu contraseña?',
      );
      expect(q('a[href="/registro"]')?.textContent).toContain('Regístrate');
    });

    it('no roba el foco ni muestra aviso en una carga normal', () => {
      expect(document.activeElement).not.toBe(q('h1'));
      expect(el().textContent).not.toContain(MENSAJE_CIERRE_INACTIVIDAD);
    });

    it('con campos vacíos no envía, avisa y lleva el foco al primer campo', async () => {
      await enviar();
      await fixture.whenStable();
      http.expectNone(URL_LOGIN);
      const errores = Array.from(el().querySelectorAll('mat-error')).map((e) => e.textContent);
      expect(errores.length).toBe(2);
      expect(errores.every((e) => e?.includes('Este campo es obligatorio.'))).toBe(true);
      expect(el().textContent).toContain(MENSAJE_COMPLETAR_CAPTCHA);
      expect(document.activeElement?.id).toBe('identificador');
    });

    it('con datos pero sin CAPTCHA no envía', async () => {
      await escribir('#identificador', 'camila');
      await escribir('#contrasena', 'x');
      await enviar();
      http.expectNone(URL_LOGIN);
      expect(el().textContent).toContain(MENSAJE_COMPLETAR_CAPTCHA);
    });
  });

  describe('envío', () => {
    beforeEach(() => crear());

    it.each([
      ['CLIENTE', 'ACTIVO', '/'],
      ['ADMINISTRADOR', 'ACTIVO', '/admin/vuelos'],
      ['ROOT', 'ACTIVO', '/administradores'],
      ['ADMINISTRADOR', 'PENDIENTE_REGISTRO', '/completar-registro'],
    ])('HU-2.1: %s %s va a %s', async (tipo, estado, ruta) => {
      await llenarYEnviar();
      const req = http.expectOne(URL_LOGIN);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ identificador: 'Camila.Rojas', contrasena: 'Abc12345!' });
      expect(req.request.headers.get('X-Turnstile-Token')).toBe('token-captcha');
      req.flush({ token: 'jwt', expiraEn: 'x', usuario: usuario(tipo, estado) });
      await asentar();
      expect(sesion.token()).toBe('jwt');
      expect(navegar).toHaveBeenCalledWith(ruta);
    });

    it('HU-15: un cliente que venía del resumen del viaje vuelve a él', async () => {
      const resumen = '/vuelos?viaje=SOLO_IDA&ida=1001&claseIda=PRIMERA';
      sesion.volverTrasEntrar.set(resumen);
      await llenarYEnviar();
      http
        .expectOne(URL_LOGIN)
        .flush({ token: 'jwt', expiraEn: 'x', usuario: usuario('CLIENTE', 'ACTIVO') });
      await asentar();
      expect(navegar).toHaveBeenCalledWith(resumen);
      expect(sesion.volverTrasEntrar()).toBeNull();
    });

    it('HU-2.2: reinicia el CAPTCHA tras cada respuesta y no inicia sesión si se rechaza', async () => {
      await llenarYEnviar();
      http
        .expectOne(URL_LOGIN)
        .flush(
          { codigo: 'CAPTCHA_INVALIDO', mensaje: 'La verificación de seguridad no es válida.' },
          { status: 400, statusText: 'Bad Request' },
        );
      await asentar();
      expect(api.reset).toHaveBeenCalledTimes(1);
      expect(sesion.token()).toBeNull();
      expect(navegar).not.toHaveBeenCalled();
      expect(q('app-aviso')?.textContent).toContain('La verificación de seguridad no es válida.');
    });

    it('HU-2.3: usuario inexistente se muestra bajo el campo de identificador', async () => {
      await llenarYEnviar();
      http.expectOne(URL_LOGIN).flush(
        {
          codigo: 'USUARIO_NO_EXISTE',
          mensaje: 'No existe una cuenta con ese usuario o correo.',
        },
        { status: 401, statusText: 'Unauthorized' },
      );
      await asentar();
      const error = q('#identificador')?.closest('app-campo-texto')?.querySelector('mat-error');
      expect(error?.textContent).toContain('No existe una cuenta con ese usuario o correo.');
      expect(
        q('#contrasena')?.closest('app-campo-contrasena')?.querySelector('mat-error'),
      ).toBeNull();
      expect(sesion.token()).toBeNull();
    });

    it('HU-2.4: contraseña incorrecta se muestra bajo el campo de contraseña y permite reenviar', async () => {
      await llenarYEnviar();
      http.expectOne(URL_LOGIN).flush(
        {
          codigo: 'CONTRASENA_INCORRECTA',
          mensaje: 'La contraseña es incorrecta. Inténtalo de nuevo.',
        },
        { status: 401, statusText: 'Unauthorized' },
      );
      await asentar();
      const error = q('#contrasena')?.closest('app-campo-contrasena')?.querySelector('mat-error');
      expect(error?.textContent).toContain('La contraseña es incorrecta. Inténtalo de nuevo.');
      expect(document.activeElement?.id).toBe('contrasena');

      // El mismo valor se puede reenviar (el error del servidor no bloquea el formulario).
      resolverCaptcha('otro-token');
      await enviar();
      http
        .expectOne(URL_LOGIN)
        .flush(
          { token: 'jwt', expiraEn: 'x', usuario: usuario('CLIENTE') },
          { status: 200, statusText: 'OK' },
        );
      await asentar();
      expect(sesion.token()).toBe('jwt');
    });

    it('HU-2.4: cuenta bloqueada se avisa en bloque con el enlace a recuperar la contraseña', async () => {
      await llenarYEnviar();
      http.expectOne(URL_LOGIN).flush(
        {
          codigo: 'CUENTA_BLOQUEADA',
          mensaje: 'Tu cuenta está bloqueada. Recupera tu contraseña para volver a entrar.',
        },
        { status: 403, statusText: 'Forbidden' },
      );
      await asentar();
      const aviso = q('app-aviso.aviso--error');
      expect(aviso?.textContent).toContain('Tu cuenta está bloqueada.');
      const enlace = aviso?.querySelector<HTMLAnchorElement>('a');
      expect(enlace?.textContent).toContain('Recuperar contraseña');
      expect(enlace?.getAttribute('href')).toBe('/recuperar-contrasena');
    });

    describe('aviso de bloqueo visible y con foco', () => {
      const bloquear = async () => {
        await llenarYEnviar();
        http
          .expectOne(URL_LOGIN)
          .flush(
            { codigo: 'CUENTA_BLOQUEADA', mensaje: 'Tu cuenta está bloqueada.' },
            { status: 403, statusText: 'Forbidden' },
          );
        await asentar();
      };

      const simularMovimiento = (reducido: boolean) => {
        window.matchMedia = ((consulta: string) =>
          ({ matches: reducido, media: consulta }) as MediaQueryList) as typeof window.matchMedia;
      };

      let desplazar: ReturnType<typeof vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>>;
      beforeEach(() => {
        desplazar = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
        Element.prototype.scrollIntoView = desplazar;
      });
      afterEach(() => {
        delete (Element.prototype as Partial<Element>).scrollIntoView;
        delete (window as Partial<Window>).matchMedia;
      });

      it('trae el aviso a la vista y le da el foco', async () => {
        simularMovimiento(false);
        await bloquear();
        const contenedor = q('.aviso-envoltura');
        expect(contenedor?.getAttribute('tabindex')).toBe('-1');
        expect(desplazar).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
        expect(document.activeElement).toBe(contenedor);
      });

      it('con prefers-reduced-motion el desplazamiento es sin animación', async () => {
        simularMovimiento(true);
        await bloquear();
        expect(desplazar).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
      });
    });

    it('HU-2.6: cuenta no disponible se avisa en bloque, sin enlace', async () => {
      await llenarYEnviar();
      http
        .expectOne(URL_LOGIN)
        .flush(
          { codigo: 'CUENTA_NO_DISPONIBLE', mensaje: 'Esta cuenta no está disponible.' },
          { status: 403, statusText: 'Forbidden' },
        );
      await asentar();
      const aviso = q('app-aviso.aviso--error');
      expect(aviso?.textContent).toContain('Esta cuenta no está disponible.');
      expect(aviso?.querySelector('a')).toBeNull();
    });

    it('sin conexión muestra el mensaje en español', async () => {
      await llenarYEnviar();
      http.expectOne(URL_LOGIN).error(new ProgressEvent('error'));
      await asentar();
      expect(q('app-aviso')?.textContent).toContain('No hay conexión con el servidor.');
    });

    it('mientras envía, el botón se deshabilita y muestra el spinner', async () => {
      await llenarYEnviar();
      expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
      expect(q('button[type="submit"] mat-spinner')).toBeTruthy();
      http.expectOne(URL_LOGIN).flush({}, { status: 500, statusText: 'Error' });
      await asentar();
      expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
    });
  });

  describe('tras cerrar la sesión', () => {
    it('HU-2.8: el foco queda en el h1', async () => {
      await crear('manual');
      await fixture.whenStable();
      expect(document.activeElement).toBe(q('h1'));
      expect(el().textContent).not.toContain(MENSAJE_CIERRE_INACTIVIDAD);
      expect(sesion.motivoCierre()).toBeNull();
    });

    it('HU-3.6: tras restablecer la contraseña muestra el aviso de éxito una sola vez', async () => {
      localStorage.clear();
      TestBed.configureTestingModule({
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      });
      http = TestBed.inject(HttpTestingController);
      TestBed.inject(SesionService).avisoExito.set(
        'Tu contraseña se actualizó. Ya puedes iniciar sesión.',
      );
      window.turnstile = { render: vi.fn(() => 'w'), reset: vi.fn(), remove: vi.fn() };
      fixture = TestBed.createComponent(IniciarSesion);
      await fixture.whenStable();
      expect(q('app-aviso.aviso--exito')?.textContent).toContain('Tu contraseña se actualizó.');
      expect(document.activeElement).toBe(q('h1'));
      expect(TestBed.inject(SesionService).avisoExito()).toBeNull();
    });

    it('al intentar entrar, el aviso de llegada se oculta y solo queda el error del servidor', async () => {
      await crear('cuenta-no-disponible');
      await fixture.whenStable();
      expect(el().textContent).toContain('Tu cuenta no está disponible.');
      await llenarYEnviar();
      expect(el().textContent).not.toContain('Tu cuenta no está disponible.');
      http
        .expectOne(`${environment.apiUrl}/auth/iniciar-sesion`)
        .flush(
          { codigo: 'CUENTA_NO_DISPONIBLE', mensaje: 'Esta cuenta no está disponible.' },
          { status: 401, statusText: 'Unauthorized' },
        );
      await asentar();
      const avisos = Array.from(el().querySelectorAll('app-aviso'));
      expect(avisos.length).toBe(1);
      expect(avisos[0].textContent).toContain('Esta cuenta no está disponible.');
    });

    it('HU-8.4: una cuenta no disponible muestra «Tu cuenta no está disponible.» una sola vez', async () => {
      await crear('cuenta-no-disponible');
      await fixture.whenStable();
      expect(q('app-aviso.aviso--error')?.textContent).toContain('Tu cuenta no está disponible.');
      expect(document.activeElement).toBe(q('h1'));
      expect(sesion.motivoCierre()).toBeNull();
      expect(el().textContent).not.toContain(MENSAJE_CIERRE_INACTIVIDAD);
    });

    it('el cierre por inactividad muestra «Tu sesión se cerró por inactividad.»', async () => {
      await crear('inactividad');
      await fixture.whenStable();
      expect(q('app-aviso.aviso--informacion')?.textContent).toContain(
        'Tu sesión se cerró por inactividad.',
      );
      expect(document.activeElement).toBe(q('h1'));
    });
  });
});
