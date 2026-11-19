import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { ApiTurnstile, OpcionesTurnstile } from '../../compartido/captcha-turnstile/turnstile';
import { Ubicacion } from '../../core/modelos/ubicacion';
import { SesionService } from '../../core/sesion/sesion.service';
import { UbicacionesApiService } from '../../core/ubicaciones/ubicaciones-api.service';
import { Registro } from './registro';
import { MENSAJE_ACEPTAR_DATOS, MENSAJE_COMPLETAR_CAPTCHA } from './paso-confirmar/paso-confirmar';

const URL_REGISTRO = `${environment.apiUrl}/auth/registro`;

const PAISES: Ubicacion[] = [
  { codigo: 'CO', nombre: 'Colombia' },
  { codigo: 'ES', nombre: 'España' },
];
const DEPARTAMENTOS: Ubicacion[] = [
  { codigo: '05', nombre: 'Antioquia' },
  { codigo: '66', nombre: 'Risaralda' },
];
const MUNICIPIOS: Record<string, Ubicacion[]> = {
  '05': [{ codigo: '05001', nombre: 'Medellín' }],
  '66': [
    { codigo: '66001', nombre: 'Pereira' },
    { codigo: '66682', nombre: 'Santa Rosa de Cabal' },
  ],
};
const ubicacionesFalsas = {
  paises: () => Promise.resolve(PAISES),
  departamentos: () => Promise.resolve(DEPARTAMENTOS),
  municipios: (codigo: string) => Promise.resolve(MUNICIPIOS[codigo] ?? []),
};

const usuarioRespuesta = {
  id: 'u1',
  usuario: 'camila.rojas',
  correo: 'camila@correo.com',
  tipo: 'CLIENTE',
  estado: 'ACTIVO',
};

describe('Registro (asistente de 4 pasos)', () => {
  let fixture: ComponentFixture<Registro>;
  let cargador: HarnessLoader;
  let http: HttpTestingController;
  let sesion: SesionService;
  let navegar: ReturnType<typeof vi.spyOn>;
  let opcionesCaptcha: OpcionesTurnstile[];
  let api: ApiTurnstile;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
    el().querySelector<T>(selector);
  const titulo = () => q('h1')?.textContent?.trim();
  const textoPaso = () => q('.progreso__texto')?.textContent?.trim();
  const segmentos = () => el().querySelectorAll('.progreso__tramo--completo').length;

  async function escribir(selector: string, valor: string): Promise<void> {
    const entrada = q<HTMLInputElement>(selector) as HTMLInputElement;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  /** Espera a que termine la cadena asíncrona que sigue a una respuesta HTTP. */
  async function asentar(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolver) => setTimeout(resolver, 0));
    await fixture.whenStable();
  }

  async function pulsar(texto: string): Promise<void> {
    const boton = Array.from(el().querySelectorAll<HTMLButtonElement>('form button')).find((b) =>
      b.textContent?.includes(texto),
    );
    expect(boton, `botón «${texto}»`).toBeTruthy();
    boton?.click();
    await fixture.whenStable();
  }

  async function elegir(selector: string, opcion: string): Promise<void> {
    const lista = await cargador.getHarness(MatSelectHarness.with({ selector }));
    await lista.clickOptions({ text: opcion });
    await fixture.whenStable();
  }

  async function llenarPaso1(): Promise<void> {
    await escribir('#dni', '1088 123-456');
    await escribir('#nombres', 'Camila Andrea');
    await escribir('#apellidos', 'Rojas Gómez');
  }

  async function llenarPaso2(): Promise<void> {
    await escribir('#fecha-nacimiento', '14/03/1998');
    await elegir('#departamento-nacimiento', 'Risaralda');
    await elegir('#municipio-nacimiento', 'Pereira');
    await escribir('#direccion-facturacion', 'Cra. 7 #20-15, Pereira');
    await elegir('#genero', 'Femenino');
  }

  async function llenarPaso3(): Promise<void> {
    await escribir('#correo', 'Camila@Correo.com');
    await escribir('#usuario', 'Camila.Rojas');
    await escribir('#contrasena', 'Abc12345!');
  }

  async function irAlPaso4(): Promise<void> {
    await llenarPaso1();
    await pulsar('Continuar');
    await llenarPaso2();
    await pulsar('Continuar');
    await llenarPaso3();
    await pulsar('Continuar');
    expect(titulo()).toBe('Confirma y termina');
  }

  async function marcarCasilla(texto: string): Promise<void> {
    const casilla = Array.from(el().querySelectorAll<HTMLElement>('mat-checkbox')).find((c) =>
      c.textContent?.includes(texto),
    );
    casilla?.querySelector<HTMLInputElement>('input')?.click();
    await fixture.whenStable();
  }

  function resolverCaptcha(token = 'token-captcha'): void {
    opcionesCaptcha[opcionesCaptcha.length - 1].callback?.(token);
  }

  beforeEach(async () => {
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
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UbicacionesApiService, useValue: ubicacionesFalsas },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionService);
    navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(Registro);
    cargador = TestbedHarnessEnvironment.loader(fixture);
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
    delete window.turnstile;
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('pasos 1 a 3 (HU-1.3 a HU-1.4, frontend)', () => {
    it('empieza en «Paso 1 de 4» con un segmento completo y un único h1', () => {
      expect(textoPaso()).toBe('Paso 1 de 4');
      expect(segmentos()).toBe(1);
      expect(titulo()).toBe('Tus datos de identificación');
      expect(el().querySelectorAll('h1').length).toBe(1);
    });

    it('«Continuar» no avanza con errores y los muestra en español', async () => {
      await pulsar('Continuar');
      expect(titulo()).toBe('Tus datos de identificación');
      expect(textoPaso()).toBe('Paso 1 de 4');
      const errores = Array.from(el().querySelectorAll('mat-error')).map((e) =>
        e.textContent?.trim(),
      );
      expect(errores.length).toBe(3);
      expect(errores.every((e) => e?.includes('Este campo es obligatorio.'))).toBe(true);
    });

    it('lleva el foco al primer campo con error', async () => {
      await pulsar('Continuar');
      await fixture.whenStable();
      expect(document.activeElement?.id).toBe('dni');
    });

    it('valida el documento según su tipo', async () => {
      await escribir('#dni', 'ABC123');
      await escribir('#nombres', 'Camila');
      await escribir('#apellidos', 'Rojas');
      await pulsar('Continuar');
      expect(q('mat-error')?.textContent).toContain('cédula debe tener de 6 a 10 dígitos');

      await elegir('#tipo-documento', 'Pasaporte');
      await pulsar('Continuar');
      expect(titulo()).toBe('Más sobre ti');
    });

    it('con datos válidos avanza, actualiza «Paso n de 4» y mueve el foco al título', async () => {
      await llenarPaso1();
      await pulsar('Continuar');
      expect(titulo()).toBe('Más sobre ti');
      expect(textoPaso()).toBe('Paso 2 de 4');
      expect(segmentos()).toBe(2);
      expect(document.activeElement).toBe(q('h1'));
    });

    it('«Atrás» conserva lo escrito en el paso anterior', async () => {
      await llenarPaso1();
      await pulsar('Continuar');
      await pulsar('Atrás');
      expect(titulo()).toBe('Tus datos de identificación');
      expect(q<HTMLInputElement>('#nombres')?.value).toBe('Camila Andrea');
      expect(q<HTMLInputElement>('#dni')?.value).toBe('1088 123-456');
      expect(document.activeElement).toBe(q('h1'));
    });

    it('género «Otro» pide un texto obligatorio de hasta 40 caracteres', async () => {
      await llenarPaso1();
      await pulsar('Continuar');
      await llenarPaso2();
      expect(q('#genero-otro')).toBeNull();

      await elegir('#genero', 'Otro');
      expect(q('#genero-otro')).toBeTruthy();
      await pulsar('Continuar');
      expect(titulo()).toBe('Más sobre ti');
      expect(
        q('#genero-otro')?.closest('app-campo-texto')?.querySelector('mat-error')?.textContent,
      ).toContain('Este campo es obligatorio.');

      await escribir('#genero-otro', 'g'.repeat(41));
      await pulsar('Continuar');
      expect(titulo()).toBe('Más sobre ti');

      await escribir('#genero-otro', 'No me identifico');
      await pulsar('Continuar');
      expect(titulo()).toBe('Crea tu cuenta de acceso');
    });

    it('HU-1.1: el paso 2 pide País, Departamento y Municipio y no deja avanzar sin ellos', async () => {
      await llenarPaso1();
      await pulsar('Continuar');
      expect(q('#lugar-nacimiento')).toBeNull();
      expect(q('#pais-nacimiento')?.textContent).toContain('Colombia');
      await escribir('#fecha-nacimiento', '14/03/1998');
      await escribir('#direccion-facturacion', 'Cra. 7 #20-15, Pereira');
      await elegir('#genero', 'Femenino');
      await pulsar('Continuar');
      expect(titulo()).toBe('Más sobre ti');
      expect(el().textContent).toContain('Elige el departamento.');
    });

    it('rechaza una fecha futura, una de más de 120 años y una mal escrita', async () => {
      await llenarPaso1();
      await pulsar('Continuar');
      await llenarPaso2();

      const anioSiguiente = new Date().getFullYear() + 1;
      await escribir('#fecha-nacimiento', `01/01/${anioSiguiente}`);
      await pulsar('Continuar');
      expect(titulo()).toBe('Más sobre ti');
      expect(q('mat-error')?.textContent).toContain('futura');

      await escribir('#fecha-nacimiento', '01/01/1800');
      await pulsar('Continuar');
      expect(titulo()).toBe('Más sobre ti');
      expect(q('mat-error')?.textContent).toContain('120 años');

      await escribir('#fecha-nacimiento', '31/02/2000');
      await pulsar('Continuar');
      expect(titulo()).toBe('Más sobre ti');
      expect(q('mat-error')?.textContent).toContain('dd/mm/aaaa');
    });

    it('un menor de edad sigue siendo válido para el cliente (sin edad mínima)', async () => {
      await llenarPaso1();
      await pulsar('Continuar');
      await llenarPaso2();
      const anio = new Date().getFullYear() - 10;
      await escribir('#fecha-nacimiento', `01/01/${anio}`);
      await pulsar('Continuar');
      expect(titulo()).toBe('Crea tu cuenta de acceso');
      expect(q('mat-error')).toBeNull();
    });

    it('un usuario reservado no deja avanzar', async () => {
      await llenarPaso1();
      await pulsar('Continuar');
      await llenarPaso2();
      await pulsar('Continuar');
      await llenarPaso3();
      await escribir('#usuario', 'adm_camila');
      await pulsar('Continuar');
      expect(titulo()).toBe('Crea tu cuenta de acceso');
      expect(el().textContent).toContain('reservado');
    });

    it('muestra las reglas de la contraseña en vivo (RNF-03)', async () => {
      await llenarPaso1();
      await pulsar('Continuar');
      await llenarPaso2();
      await pulsar('Continuar');
      expect(el().querySelectorAll('.regla--cumple').length).toBe(0);
      await escribir('#contrasena', 'Abc12345!');
      expect(el().querySelectorAll('.regla--cumple').length).toBe(5);
    });
  });

  describe('paso 4 y envío (HU-1.1, 1.3, 1.5 a 1.8)', () => {
    it('HU-1.8: avisa que documento, fecha, lugar de nacimiento, correo y usuario no se podrán cambiar', async () => {
      await irAlPaso4();
      const aviso = q('app-aviso');
      expect(aviso?.textContent).toContain(
        'el documento, la fecha de nacimiento, el lugar de nacimiento, el correo y el usuario no se podrán cambiar',
      );
      expect(aviso?.getAttribute('role')).toBe('status');
    });

    it('la suscripción a noticias empieza desmarcada', async () => {
      await irAlPaso4();
      const casillas = Array.from(el().querySelectorAll<HTMLInputElement>('mat-checkbox input'));
      expect(casillas.length).toBe(2);
      expect(casillas.every((c) => !c.checked)).toBe(true);
    });

    it('HU-1.5: sin marcar la casilla de datos no envía y lo indica', async () => {
      await irAlPaso4();
      resolverCaptcha();
      await pulsar('Crear cuenta');
      http.expectNone(URL_REGISTRO);
      expect(el().textContent).toContain(MENSAJE_ACEPTAR_DATOS);
      expect(sesion.token()).toBeNull();
    });

    it('sin CAPTCHA resuelto no envía y pide completarlo', async () => {
      await irAlPaso4();
      await marcarCasilla('Acepto el');
      await pulsar('Crear cuenta');
      http.expectNone(URL_REGISTRO);
      expect(el().textContent).toContain(MENSAJE_COMPLETAR_CAPTCHA);
    });

    it('HU-1.1: envía multipart con los datos normalizados y el CAPTCHA en la cabecera, y llega a su inicio', async () => {
      await irAlPaso4();
      await marcarCasilla('Quiero recibir noticias');
      await marcarCasilla('Acepto el');
      resolverCaptcha('tok-123');
      await pulsar('Crear cuenta');

      const req = http.expectOne(URL_REGISTRO);
      expect(req.request.method).toBe('POST');
      expect(req.request.headers.get('X-Turnstile-Token')).toBe('tok-123');
      const cuerpo = req.request.body as FormData;
      expect(cuerpo).toBeInstanceOf(FormData);
      expect(Object.fromEntries(cuerpo.entries())).toEqual({
        tipoDocumento: 'CEDULA_CIUDADANIA',
        dni: '1088123456',
        nombres: 'Camila Andrea',
        apellidos: 'Rojas Gómez',
        fechaNacimiento: '1998-03-14',
        paisNacimiento: 'CO',
        departamentoNacimiento: '66',
        municipioNacimiento: '66001',
        direccionFacturacion: 'Cra. 7 #20-15, Pereira',
        genero: 'FEMENINO',
        correo: 'camila@correo.com',
        usuario: 'camila.rojas',
        contrasena: 'Abc12345!',
        suscritoNoticias: 'true',
        aceptaTratamientoDatos: 'true',
      });
      // Mientras se envía, el botón se deshabilita y muestra el spinner.
      const crear = Array.from(el().querySelectorAll<HTMLButtonElement>('form button')).find((b) =>
        b.textContent?.includes('Crear cuenta'),
      );
      expect(crear?.disabled).toBe(true);
      expect(crear?.querySelector('mat-spinner')).toBeTruthy();

      req.flush({
        token: 'jwt',
        expiraEn: '2026-10-18T13:00:00Z',
        usuario: usuarioRespuesta,
        fotoGuardada: null,
      });
      await asentar();

      expect(sesion.token()).toBe('jwt');
      expect(localStorage.getItem('aerolink_token')).toBe('jwt');
      expect(sesion.usuario()?.usuario).toBe('camila.rojas');
      expect(navegar).toHaveBeenCalledWith('/');
      expect(sesion.fotoNoGuardada()).toBe(false);
      expect(api.reset).toHaveBeenCalled();
    });

    it('HU-1.3: con otro país envía solo el país, sin departamento ni municipio ni lugarNacimiento', async () => {
      await llenarPaso1();
      await pulsar('Continuar');
      await llenarPaso2();
      await elegir('#pais-nacimiento', 'España');
      await pulsar('Continuar');
      await llenarPaso3();
      await pulsar('Continuar');
      await marcarCasilla('Acepto el');
      resolverCaptcha();
      await pulsar('Crear cuenta');
      const cuerpo = http.expectOne(URL_REGISTRO).request.body as FormData;
      expect(cuerpo.get('paisNacimiento')).toBe('ES');
      expect(cuerpo.has('departamentoNacimiento')).toBe(false);
      expect(cuerpo.has('municipioNacimiento')).toBe(false);
      expect(cuerpo.has('lugarNacimiento')).toBe(false);
    });

    it('HU-1.4: un error del servidor en municipioNacimiento lleva al paso 2 y se muestra', async () => {
      await irAlPaso4();
      await marcarCasilla('Acepto el');
      resolverCaptcha();
      await pulsar('Crear cuenta');
      http.expectOne(URL_REGISTRO).flush(
        {
          estadoHttp: 400,
          codigo: 'VALIDACION',
          mensaje: 'Hay datos con un formato inválido.',
          errores: [
            {
              campo: 'municipioNacimiento',
              mensaje: 'Elige un municipio del departamento elegido.',
            },
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await asentar();
      expect(titulo()).toBe('Más sobre ti');
      expect(textoPaso()).toBe('Paso 2 de 4');
      expect(el().textContent).toContain('Elige un municipio del departamento elegido.');
    });

    it('sin suscripción marcada envía suscritoNoticias=false y sin foto no manda «imagen»', async () => {
      await irAlPaso4();
      await marcarCasilla('Acepto el');
      resolverCaptcha();
      await pulsar('Crear cuenta');
      const cuerpo = http.expectOne(URL_REGISTRO).request.body as FormData;
      expect(cuerpo.get('suscritoNoticias')).toBe('false');
      expect(cuerpo.has('imagen')).toBe(false);
    });

    it('HU-1.3: un 409 muestra cada dato repetido y vuelve al paso del primero', async () => {
      await irAlPaso4();
      await marcarCasilla('Acepto el');
      resolverCaptcha();
      await pulsar('Crear cuenta');
      http.expectOne(URL_REGISTRO).flush(
        {
          estadoHttp: 409,
          codigo: 'DATO_REPETIDO',
          mensaje: 'Hay datos repetidos.',
          errores: [
            { campo: 'correo', mensaje: 'Ese correo ya está registrado.' },
            { campo: 'dni', mensaje: 'Ese documento ya está registrado.' },
          ],
        },
        { status: 409, statusText: 'Conflict' },
      );
      await asentar();

      // El primero de la lista es el correo (paso 3).
      expect(titulo()).toBe('Crea tu cuenta de acceso');
      expect(
        q('#correo')?.closest('app-campo-texto')?.querySelector('mat-error')?.textContent,
      ).toContain('Ese correo ya está registrado.');
      expect(sesion.token()).toBeNull();
      expect(navegar).not.toHaveBeenCalled();

      // El otro dato repetido queda marcado en su paso.
      await pulsar('Atrás');
      await pulsar('Atrás');
      expect(titulo()).toBe('Tus datos de identificación');
      expect(
        q('#dni')?.closest('app-campo-texto')?.querySelector('mat-error')?.textContent,
      ).toContain('Ese documento ya está registrado.');
    });

    it('HU-1.3: el error del servidor desaparece al corregir el dato', async () => {
      await irAlPaso4();
      await marcarCasilla('Acepto el');
      resolverCaptcha();
      await pulsar('Crear cuenta');
      http.expectOne(URL_REGISTRO).flush(
        {
          estadoHttp: 409,
          codigo: 'DATO_REPETIDO',
          mensaje: 'x',
          errores: [{ campo: 'usuario', mensaje: 'Ese usuario ya existe.' }],
        },
        { status: 409, statusText: 'Conflict' },
      );
      await asentar();
      expect(el().textContent).toContain('Ese usuario ya existe.');
      await escribir('#usuario', 'camila.rojas2');
      expect(el().textContent).not.toContain('Ese usuario ya existe.');
    });

    it('un error de validación del servidor lleva al paso del campo', async () => {
      await irAlPaso4();
      await marcarCasilla('Acepto el');
      resolverCaptcha();
      await pulsar('Crear cuenta');
      http.expectOne(URL_REGISTRO).flush(
        {
          estadoHttp: 400,
          codigo: 'VALIDACION',
          mensaje: 'Hay datos con un formato inválido.',
          errores: [{ campo: 'fechaNacimiento', mensaje: 'La fecha de nacimiento no es válida.' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await asentar();
      expect(titulo()).toBe('Más sobre ti');
      expect(el().textContent).toContain('La fecha de nacimiento no es válida.');
    });

    it('un CAPTCHA rechazado muestra un aviso, no crea sesión y reinicia el widget (HU-1.2)', async () => {
      await irAlPaso4();
      await marcarCasilla('Acepto el');
      resolverCaptcha();
      await pulsar('Crear cuenta');
      http.expectOne(URL_REGISTRO).flush(
        {
          estadoHttp: 400,
          codigo: 'CAPTCHA_INVALIDO',
          mensaje: 'No se pudo verificar que eres una persona.',
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await asentar();
      expect(q('app-aviso[role="alert"]')?.textContent).toContain(
        'No se pudo verificar que eres una persona.',
      );
      expect(sesion.token()).toBeNull();
      expect(api.reset).toHaveBeenCalled();
      // El botón vuelve a estar disponible.
      const crear = Array.from(el().querySelectorAll<HTMLButtonElement>('form button')).find((b) =>
        b.textContent?.includes('Crear cuenta'),
      );
      expect(crear?.disabled).toBe(false);
    });

    it('una imagen rechazada por el servidor (413) se indica bajo la foto', async () => {
      await irAlPaso4();
      await marcarCasilla('Acepto el');
      resolverCaptcha();
      await pulsar('Crear cuenta');
      http.expectOne(URL_REGISTRO).flush(
        {
          estadoHttp: 413,
          codigo: 'CARGA_DEMASIADO_GRANDE',
          mensaje: 'El archivo supera el tamaño máximo permitido.',
        },
        { status: 413, statusText: 'Payload Too Large' },
      );
      await asentar();
      expect(titulo()).toBe('Confirma y termina');
      expect(q('.foto + p[role="alert"], p.campo__error')?.textContent).toContain(
        'El archivo supera el tamaño máximo permitido.',
      );
    });

    it('sin conexión muestra el mensaje en español', async () => {
      await irAlPaso4();
      await marcarCasilla('Acepto el');
      resolverCaptcha();
      await pulsar('Crear cuenta');
      http.expectOne(URL_REGISTRO).error(new ProgressEvent('error'), { status: 0 });
      await asentar();
      expect(q('app-aviso[role="alert"]')?.textContent).toContain(
        'No hay conexión con el servidor.',
      );
    });

    it('HU-1.7: con fotoGuardada=false deja el aviso pendiente para «Inicio del cliente»', async () => {
      await irAlPaso4();
      await marcarCasilla('Acepto el');
      resolverCaptcha();
      await pulsar('Crear cuenta');
      http.expectOne(URL_REGISTRO).flush({
        token: 'jwt',
        expiraEn: '2026-10-18T13:00:00Z',
        usuario: usuarioRespuesta,
        fotoGuardada: false,
      });
      await asentar();
      expect(sesion.fotoNoGuardada()).toBe(true);
      expect(navegar).toHaveBeenCalledWith('/');
    });

    it('HU-15: un cliente que venía del resumen del viaje vuelve a él al registrarse', async () => {
      const resumen = '/vuelos?viaje=SOLO_IDA&ida=1001&claseIda=ECONOMICA';
      sesion.volverTrasEntrar.set(resumen);
      await irAlPaso4();
      await marcarCasilla('Acepto el');
      resolverCaptcha();
      await pulsar('Crear cuenta');
      http.expectOne(URL_REGISTRO).flush({
        token: 'jwt',
        expiraEn: '2026-10-18T13:00:00Z',
        usuario: usuarioRespuesta,
        fotoGuardada: null,
      });
      await asentar();
      expect(navegar).toHaveBeenCalledWith(resumen);
      expect(sesion.volverTrasEntrar()).toBeNull();
    });
  });
});
