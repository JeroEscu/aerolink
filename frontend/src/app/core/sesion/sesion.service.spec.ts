import { HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { UsuarioActual } from '../modelos/usuario';
import { ContadorMensajesService } from '../mensajes/contador-mensajes.service';
import { PanelMensajesService } from '../mensajes/panel-mensajes.service';
import { autenticacionInterceptor } from './autenticacion.interceptor';
import {
  CLAVE_AVISO_INACTIVIDAD,
  CLAVE_TOKEN,
  CLAVE_ULTIMA_ACTIVIDAD,
  CLAVE_ULTIMA_RENOVACION,
  SesionService,
} from './sesion.service';

const URL_YO = `${environment.apiUrl}/usuarios/yo`;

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

describe('SesionService', () => {
  let controlador: HttpTestingController;

  function crear(): SesionService {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([autenticacionInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    controlador = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    return TestBed.inject(SesionService);
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    controlador.verify();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('sin token no llama a la API al restaurar', async () => {
    const sesion = crear();
    await sesion.restaurar();
    controlador.expectNone(URL_YO);
    expect(sesion.usuario()).toBeNull();
  });

  it('restaura la sesión con usuarios/yo', async () => {
    localStorage.setItem(CLAVE_TOKEN, 'abc');
    const sesion = crear();
    const promesa = sesion.restaurar();
    const req = controlador.expectOne(URL_YO);
    expect(req.request.headers.get('Authorization')).toBe('Bearer abc');
    req.flush(cliente);
    await promesa;
    expect(sesion.usuario()).toEqual(cliente);
    expect(sesion.rol()).toBe('CLIENTE');
  });

  it('borra la sesión si usuarios/yo responde 401', async () => {
    localStorage.setItem(CLAVE_TOKEN, 'vencido');
    const sesion = crear();
    const promesa = sesion.restaurar();
    controlador.expectOne(URL_YO).flush({}, { status: 401, statusText: 'Unauthorized' });
    await promesa;
    expect(sesion.token()).toBeNull();
    expect(sesion.usuario()).toBeNull();
    expect(localStorage.getItem(CLAVE_TOKEN)).toBeNull();
  });

  it('conserva el token si falla por conexión (estado 0)', async () => {
    localStorage.setItem(CLAVE_TOKEN, 'abc');
    const sesion = crear();
    const abrir = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
    const promesa = sesion.restaurar();
    controlador.expectOne(URL_YO).error(new ProgressEvent('error'));
    await promesa;
    expect(sesion.token()).toBe('abc');
    expect(sesion.usuario()).toBeNull();
    expect(abrir).toHaveBeenCalledWith('No hay conexión con el servidor.', 'Entendido', {
      duration: 10000,
    });
  });

  it('cerrarSesion borra token y usuario', async () => {
    localStorage.setItem(CLAVE_TOKEN, 'abc');
    const sesion = crear();
    const promesa = sesion.restaurar();
    controlador.expectOne(URL_YO).flush(cliente);
    await promesa;
    sesion.cerrarSesion();
    expect(sesion.token()).toBeNull();
    expect(sesion.usuario()).toBeNull();
    expect(localStorage.getItem(CLAVE_TOKEN)).toBeNull();
  });

  it('cerrarSesion reinicia el contador de mensajes y cierra el panel (HU-28)', () => {
    const sesion = crear();
    TestBed.inject(ContadorMensajesService).fijar(3);
    const panel = TestBed.inject(PanelMensajesService);
    panel.abrir();
    sesion.cerrarSesion();
    expect(TestBed.inject(ContadorMensajesService).cantidad()).toBe(0);
    expect(panel.abierto()).toBe(false);
  });

  it('funciona aunque localStorage lance errores', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    const sesion = crear();
    expect(sesion.token()).toBeNull();
    sesion.guardarToken('abc');
    expect(sesion.token()).toBe('abc');
  });

  it('rutaDeInicio según el usuario', async () => {
    localStorage.setItem(CLAVE_TOKEN, 'abc');
    const sesion = crear();
    expect(sesion.rutaDeInicio()).toBe('/');
    const casos: [Partial<UsuarioActual>, string][] = [
      [{ tipo: 'CLIENTE' }, '/'],
      [{ tipo: 'ADMINISTRADOR' }, '/admin/vuelos'],
      [{ tipo: 'ROOT' }, '/administradores'],
      [
        { tipo: 'ADMINISTRADOR', estado: 'PENDIENTE_REGISTRO', usuario: null },
        '/completar-registro',
      ],
    ];
    for (const [parcial, ruta] of casos) {
      sesion.usuario.set({ ...cliente, ...parcial });
      expect(sesion.rutaDeInicio()).toBe(ruta);
    }
  });

  describe('rutaTrasEntrar (HU-15, plan §9.2)', () => {
    const resumen =
      '/vuelos?viaje=SOLO_IDA&origen=a&destino=b&fechaIda=2026-12-01&ida=1001&claseIda=PRIMERA';

    function conUsuario(parcial: Partial<UsuarioActual>) {
      const sesion = crear();
      sesion.usuario.set({ ...cliente, ...parcial });
      return sesion;
    }

    it('un cliente vuelve al resumen guardado y el valor se limpia', () => {
      const sesion = conUsuario({ tipo: 'CLIENTE' });
      sesion.volverTrasEntrar.set(resumen);
      expect(sesion.rutaTrasEntrar()).toBe(resumen);
      expect(sesion.volverTrasEntrar()).toBeNull();
      expect(sesion.rutaTrasEntrar()).toBe('/');
    });

    it('un administrador va a su inicio, y el valor también se limpia', () => {
      const sesion = conUsuario({ tipo: 'ADMINISTRADOR' });
      sesion.volverTrasEntrar.set(resumen);
      expect(sesion.rutaTrasEntrar()).toBe('/admin/vuelos');
      expect(sesion.volverTrasEntrar()).toBeNull();
    });

    it('sin valor, va a rutaDeInicio()', () => {
      const sesion = conUsuario({ tipo: 'CLIENTE' });
      expect(sesion.rutaTrasEntrar()).toBe('/');
      sesion.usuario.set({ ...cliente, tipo: 'ROOT' });
      expect(sesion.rutaTrasEntrar()).toBe('/administradores');
    });

    const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

    it('F3.1: un cliente vuelve a la página de elegir la solución (enlace del correo)', () => {
      const sesion = conUsuario({ tipo: 'CLIENTE' });
      sesion.volverTrasEntrar.set(`/mis-viajes/${ID}/solucion`);
      expect(sesion.rutaTrasEntrar()).toBe(`/mis-viajes/${ID}/solucion`);
      expect(sesion.volverTrasEntrar()).toBeNull();
    });

    it('T21: un cliente vuelve al check-in de su compra tras iniciar sesión', () => {
      const sesion = conUsuario({ tipo: 'CLIENTE' });
      sesion.volverTrasEntrar.set(`/mis-viajes/${ID}/check-in`);
      expect(sesion.rutaTrasEntrar()).toBe(`/mis-viajes/${ID}/check-in`);
      expect(sesion.volverTrasEntrar()).toBeNull();
    });

    it.each([
      `/mis-viajes/${ID}/check-in/otra`,
      `/mis-viajes/${ID}/check-in?x=1`,
      '/mis-viajes/abc/check-in',
      `//malo.example/mis-viajes/${ID}/check-in`,
      '/check-in',
    ])('T21: rechaza otras rutas del check-in (%s)', (ruta) => {
      const sesion = conUsuario({ tipo: 'CLIENTE' });
      sesion.volverTrasEntrar.set(ruta);
      expect(sesion.rutaTrasEntrar()).toBe('/');
    });

    it('la página de la solución solo es para el cliente: los demás roles van a su inicio', () => {
      const sesion = conUsuario({ tipo: 'ADMINISTRADOR' });
      sesion.volverTrasEntrar.set(`/mis-viajes/${ID}/solucion`);
      expect(sesion.rutaTrasEntrar()).toBe('/admin/vuelos');
    });

    it.each([
      '/mis-viajes',
      `/mis-viajes/${ID}`,
      `/mis-viajes/${ID}/solucion/otra`,
      `/mis-viajes/${ID}/solucion?x=1`,
      `/mis-viajes/${ID}/solucion#x`,
      '/mis-viajes/abc/solucion',
      `/mis-viajes/${ID.toUpperCase()}/solucion`,
      `//malo.example/mis-viajes/${ID}/solucion`,
      `https://malo.example/mis-viajes/${ID}/solucion`,
      `/x/mis-viajes/${ID}/solucion`,
    ])('rechaza otras rutas de /mis-viajes y las externas (%s)', (ruta) => {
      const sesion = conUsuario({ tipo: 'CLIENTE' });
      sesion.volverTrasEntrar.set(ruta);
      expect(sesion.rutaTrasEntrar()).toBe('/');
    });

    it('024: un cliente vuelve a /mensajes (enlace del correo) y se rechazan sus variantes', () => {
      const sesion = conUsuario({ tipo: 'CLIENTE' });
      sesion.volverTrasEntrar.set('/mensajes');
      expect(sesion.rutaTrasEntrar()).toBe('/mensajes');
      for (const ruta of ['/mensajes/x', '/mensajes?x=1', '//malo.example/mensajes', '/x/mensajes']) {
        sesion.volverTrasEntrar.set(ruta);
        expect(sesion.rutaTrasEntrar()).toBe('/');
      }
    });

    it('024: un administrador que pidió /mensajes va a su inicio', () => {
      const sesion = conUsuario({ tipo: 'ADMINISTRADOR' });
      sesion.volverTrasEntrar.set('/mensajes');
      expect(sesion.rutaTrasEntrar()).toBe('/admin/vuelos');
    });

    it.each(['/perfil', '/vuelosx', 'https://malo.example/vuelos', '//malo.example', ''])(
      'con una ruta que no empieza por /vuelos (%s) va al inicio',
      (ruta) => {
        const sesion = conUsuario({ tipo: 'CLIENTE' });
        sesion.volverTrasEntrar.set(ruta);
        expect(sesion.rutaTrasEntrar()).toBe('/');
      },
    );

    it('acepta /vuelos sola y la ficha /vuelos/1001', () => {
      const sesion = conUsuario({ tipo: 'CLIENTE' });
      sesion.volverTrasEntrar.set('/vuelos/1001');
      expect(sesion.rutaTrasEntrar()).toBe('/vuelos/1001');
      sesion.volverTrasEntrar.set('/vuelos');
      expect(sesion.rutaTrasEntrar()).toBe('/vuelos');
    });
  });

  describe('completar registro (HU-7)', () => {
    const URL_COMPLETAR = environment.apiUrl + '/auth/completar-registro';
    const pendiente: UsuarioActual = {
      ...cliente,
      tipo: 'ADMINISTRADOR',
      estado: 'PENDIENTE_REGISTRO',
    };
    const activo: UsuarioActual = { ...pendiente, estado: 'ACTIVO', usuario: 'ana.p' };

    it('envía el FormData, actualiza el usuario y no toca el token', async () => {
      localStorage.setItem(CLAVE_TOKEN, 'temporal');
      const sesion = crear();
      sesion.usuario.set(pendiente);
      const cuerpo = new FormData();
      cuerpo.append('usuario', 'ana.p');
      const promesa = sesion.completarRegistro(cuerpo);
      const req = controlador.expectOne(URL_COMPLETAR);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toBe(cuerpo);
      expect(req.request.headers.get('Authorization')).toBe('Bearer temporal');
      req.flush({ usuario: activo, fotoGuardada: null });
      await promesa;

      expect(sesion.usuario()).toEqual(activo);
      expect(sesion.pendiente()).toBe(false);
      expect(sesion.token()).toBe('temporal');
      expect(localStorage.getItem(CLAVE_TOKEN)).toBe('temporal');
      expect(sesion.fotoNoGuardada()).toBe(false);
      expect(sesion.cuentaActivada()).toBe(true);
    });

    it('fotoGuardada=false deja el aviso de foto no guardada', async () => {
      const sesion = crear();
      const promesa = sesion.completarRegistro(new FormData());
      controlador.expectOne(URL_COMPLETAR).flush({ usuario: activo, fotoGuardada: false });
      await promesa;
      expect(sesion.fotoNoGuardada()).toBe(true);
    });

    it('un error se propaga y no cambia la sesión', async () => {
      const sesion = crear();
      sesion.usuario.set(pendiente);
      const promesa = sesion.completarRegistro(new FormData());
      controlador
        .expectOne(URL_COMPLETAR)
        .flush({ codigo: 'DATO_REPETIDO' }, { status: 409, statusText: 'Conflict' });
      await expect(promesa).rejects.toBeInstanceOf(HttpErrorResponse);
      expect(sesion.usuario()).toEqual(pendiente);
      expect(sesion.cuentaActivada()).toBe(false);
    });
  });

  describe('registro (HU-1)', () => {
    const URL_REGISTRO = environment.apiUrl + '/auth/registro';
    const respuesta = { token: 'jwt', expiraEn: '2026-10-18T13:00:00Z', usuario: cliente };

    it('envía el cuerpo y el CAPTCHA en la cabecera, y deja la sesión iniciada', async () => {
      const sesion = crear();
      const cuerpo = new FormData();
      cuerpo.append('correo', 'ana@correo.com');
      const promesa = sesion.registrar(cuerpo, 'tok-captcha');
      const req = controlador.expectOne(URL_REGISTRO);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toBe(cuerpo);
      expect(req.request.headers.get('X-Turnstile-Token')).toBe('tok-captcha');
      // Sin token previo no se manda Authorization.
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({ ...respuesta, fotoGuardada: null });
      await promesa;

      expect(sesion.token()).toBe('jwt');
      expect(localStorage.getItem(CLAVE_TOKEN)).toBe('jwt');
      expect(sesion.usuario()).toEqual(cliente);
      expect(sesion.fotoNoGuardada()).toBe(false);
    });

    it('guarda la actividad y la renovación del momento de entrar (para la inactividad)', async () => {
      const sesion = crear();
      const antes = Date.now();
      sesion.iniciarConRespuesta(respuesta);
      const actividad = Number(localStorage.getItem(CLAVE_ULTIMA_ACTIVIDAD));
      const renovacion = Number(localStorage.getItem(CLAVE_ULTIMA_RENOVACION));
      expect(actividad).toBeGreaterThanOrEqual(antes);
      expect(renovacion).toBeGreaterThanOrEqual(antes);
    });

    it('HU-1.7: fotoGuardada=false deja el aviso pendiente', async () => {
      const sesion = crear();
      const promesa = sesion.registrar(new FormData(), 't');
      controlador.expectOne(URL_REGISTRO).flush({ ...respuesta, fotoGuardada: false });
      await promesa;
      expect(sesion.fotoNoGuardada()).toBe(true);
    });

    it('un error no inicia sesión y se propaga', async () => {
      const sesion = crear();
      const promesa = sesion.registrar(new FormData(), 't');
      controlador
        .expectOne(URL_REGISTRO)
        .flush({ codigo: 'DATO_REPETIDO' }, { status: 409, statusText: 'Conflict' });
      await expect(promesa).rejects.toBeInstanceOf(HttpErrorResponse);
      expect(sesion.token()).toBeNull();
      expect(sesion.usuario()).toBeNull();
    });

    it('funciona aunque localStorage lance errores', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('bloqueado');
      });
      const sesion = crear();
      sesion.iniciarConRespuesta(respuesta);
      expect(sesion.token()).toBe('jwt');
    });
  });
  describe('inicio de sesión (HU-2)', () => {
    const URL_LOGIN = environment.apiUrl + '/auth/iniciar-sesion';
    const respuesta = { token: 'jwt', expiraEn: '2026-10-18T13:00:00Z', usuario: cliente };

    it('envía identificador y contraseña con el CAPTCHA en la cabecera y deja la sesión iniciada', async () => {
      const sesion = crear();
      const promesa = sesion.iniciarSesion('  Ana.P ', 'Abc12345!', 'tok');
      const req = controlador.expectOne(URL_LOGIN);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ identificador: 'Ana.P', contrasena: 'Abc12345!' });
      expect(req.request.headers.get('X-Turnstile-Token')).toBe('tok');
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush(respuesta);
      await promesa;
      expect(sesion.token()).toBe('jwt');
      expect(sesion.usuario()).toEqual(cliente);
      expect(localStorage.getItem(CLAVE_ULTIMA_ACTIVIDAD)).not.toBeNull();
    });

    it('un 401 de credenciales no cierra sesión ni deja token, y se propaga', async () => {
      const sesion = crear();
      const cerrar = vi.spyOn(sesion, 'cerrarSesion');
      const promesa = sesion.iniciarSesion('ana.p', 'mala', 'tok');
      controlador
        .expectOne(URL_LOGIN)
        .flush({ codigo: 'CONTRASENA_INCORRECTA' }, { status: 401, statusText: 'Unauthorized' });
      await expect(promesa).rejects.toBeInstanceOf(HttpErrorResponse);
      expect(cerrar).not.toHaveBeenCalled();
      expect(sesion.token()).toBeNull();
    });
  });

  describe('renovar', () => {
    it('guarda el token nuevo y la hora de la renovación', async () => {
      localStorage.setItem(CLAVE_TOKEN, 'viejo');
      const sesion = crear();
      const promesa = sesion.renovar();
      const req = controlador.expectOne(environment.apiUrl + '/auth/renovar');
      expect(req.request.method).toBe('POST');
      expect(req.request.headers.get('Authorization')).toBe('Bearer viejo');
      req.flush({ token: 'nuevo', expiraEn: 'x' });
      await promesa;
      expect(sesion.token()).toBe('nuevo');
      expect(localStorage.getItem(CLAVE_TOKEN)).toBe('nuevo');
      expect(Number(localStorage.getItem(CLAVE_ULTIMA_RENOVACION))).toBeGreaterThan(0);
    });
  });

  describe('cierre de sesión (HU-2.8)', () => {
    function conSesion(): { sesion: SesionService; navegar: ReturnType<typeof vi.spyOn> } {
      localStorage.setItem(CLAVE_TOKEN, 'abc');
      localStorage.setItem(CLAVE_ULTIMA_ACTIVIDAD, String(Date.now()));
      localStorage.setItem(CLAVE_ULTIMA_RENOVACION, String(Date.now()));
      localStorage.setItem(CLAVE_AVISO_INACTIVIDAD, String(Date.now()));
      const sesion = crear();
      sesion.usuario.set(cliente);
      return { sesion, navegar: TestBed.inject(Router).navigateByUrl as never };
    }

    it('HU-2.8: borra las cuatro claves, lleva al inicio de sesión y deja el motivo', () => {
      const { sesion, navegar } = conSesion();
      sesion.cerrarSesion();
      for (const clave of [
        CLAVE_TOKEN,
        CLAVE_ULTIMA_ACTIVIDAD,
        CLAVE_ULTIMA_RENOVACION,
        CLAVE_AVISO_INACTIVIDAD,
      ]) {
        expect(localStorage.getItem(clave), clave).toBeNull();
      }
      expect(sesion.token()).toBeNull();
      expect(sesion.usuario()).toBeNull();
      expect(sesion.motivoCierre()).toBe('manual');
      expect(navegar).toHaveBeenCalledWith('/iniciar-sesion');
    });

    it('cerrarSesion(inactividad) deja ese motivo', () => {
      const { sesion } = conSesion();
      sesion.cerrarSesion('inactividad');
      expect(sesion.motivoCierre()).toBe('inactividad');
    });

    function evento(clave: string | null, antes: string | null, despues: string | null) {
      window.dispatchEvent(
        new StorageEvent('storage', { key: clave, oldValue: antes, newValue: despues }),
      );
    }

    it('el token borrado en otra pestaña cierra la sesión aquí y va al inicio de sesión', () => {
      const { sesion, navegar } = conSesion();
      localStorage.removeItem(CLAVE_TOKEN);
      evento(CLAVE_TOKEN, 'abc', null);
      expect(sesion.token()).toBeNull();
      expect(sesion.usuario()).toBeNull();
      expect(sesion.motivoCierre()).toBe('manual');
      expect(navegar).toHaveBeenCalledWith('/iniciar-sesion');
    });

    it('si la otra pestaña cerró por inactividad (actividad vieja), el motivo es inactividad', () => {
      const { sesion } = conSesion();
      evento(CLAVE_ULTIMA_ACTIVIDAD, String(Date.now() - 30 * 60_000), null);
      evento(CLAVE_TOKEN, 'abc', null);
      expect(sesion.motivoCierre()).toBe('inactividad');
    });

    it('una actividad reciente borrada en la otra pestaña es un cierre manual', () => {
      const { sesion } = conSesion();
      evento(CLAVE_ULTIMA_ACTIVIDAD, String(Date.now() - 1000), null);
      evento(CLAVE_TOKEN, 'abc', null);
      expect(sesion.motivoCierre()).toBe('manual');
    });

    it('un token renovado en otra pestaña actualiza la signal sin cerrar la sesión', () => {
      const { sesion, navegar } = conSesion();
      evento(CLAVE_TOKEN, 'abc', 'renovado');
      expect(sesion.token()).toBe('renovado');
      expect(sesion.usuario()).toEqual(cliente);
      expect(navegar).not.toHaveBeenCalled();
    });

    it('localStorage.clear() en otra pestaña (key null) cierra la sesión', () => {
      const { sesion, navegar } = conSesion();
      localStorage.clear();
      evento(null, null, null);
      expect(sesion.token()).toBeNull();
      expect(navegar).toHaveBeenCalledWith('/iniciar-sesion');
    });

    it('un evento de otra clave no hace nada', () => {
      const { sesion, navegar } = conSesion();
      evento('otra_cosa', null, 'x');
      expect(sesion.token()).toBe('abc');
      expect(navegar).not.toHaveBeenCalled();
    });
  });

  describe('actualizarUsuario', () => {
    it('mezcla los campos nuevos con el usuario actual', () => {
      const sesion = crear();
      sesion.usuario.set(cliente);
      sesion.actualizarUsuario({ nombres: 'Camila', imagenPerfil: 'http://x/y.png' });
      expect(sesion.usuario()).toEqual({
        ...cliente,
        nombres: 'Camila',
        imagenPerfil: 'http://x/y.png',
      });
    });

    it('sin usuario no hace nada', () => {
      const sesion = crear();
      sesion.actualizarUsuario({ nombres: 'Camila' });
      expect(sesion.usuario()).toBeNull();
    });
  });

  describe('pantallas sin sesión siguen al inicio de sesión de otra pestaña', () => {
    function sinSesionEn(url: string) {
      const sesion = crear();
      const router = TestBed.inject(Router);
      Object.defineProperty(router, 'url', { value: url, configurable: true });
      sesion.motivoCierre.set('manual');
      sesion.avisoExito.set('Tu contraseña se actualizó.');
      return { sesion, navegar: router.navigateByUrl as ReturnType<typeof vi.fn> };
    }

    async function otraPestanaInicia(): Promise<void> {
      window.dispatchEvent(
        new StorageEvent('storage', { key: CLAVE_TOKEN, oldValue: null, newValue: 'nuevo' }),
      );
      controlador.expectOne(URL_YO).flush(cliente);
      await new Promise((r) => setTimeout(r));
    }

    it.each(['/iniciar-sesion', '/registro', '/recuperar-contrasena', '/restablecer-contrasena'])(
      'en %s navega al inicio del rol y limpia los avisos',
      async (url) => {
        const { sesion, navegar } = sinSesionEn(url);
        await otraPestanaInicia();
        expect(navegar).toHaveBeenCalledWith('/');
        expect(sesion.motivoCierre()).toBeNull();
        expect(sesion.avisoExito()).toBeNull();
      },
    );

    it('ignora la consulta de la URL', async () => {
      const { navegar } = sinSesionEn('/restablecer-contrasena?token=abc');
      await otraPestanaInicia();
      expect(navegar).toHaveBeenCalledWith('/');
    });

    it.each(['/perfil', '/'])('en %s no navega', async (url) => {
      const { sesion, navegar } = sinSesionEn(url);
      await otraPestanaInicia();
      expect(sesion.usuario()).toEqual(cliente);
      expect(navegar).not.toHaveBeenCalled();
      expect(sesion.motivoCierre()).toBe('manual');
    });
  });
});
