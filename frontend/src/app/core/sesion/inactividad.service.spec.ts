import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { autenticacionInterceptor } from './autenticacion.interceptor';
import { RespuestaInactividad } from './dialogo-inactividad/dialogo-inactividad';
import { InactividadService } from './inactividad.service';
import {
  CLAVE_AVISO_INACTIVIDAD,
  CLAVE_TOKEN,
  CLAVE_ULTIMA_ACTIVIDAD,
  CLAVE_ULTIMA_RENOVACION,
  SesionService,
} from './sesion.service';

const URL_RENOVAR = `${environment.apiUrl}/auth/renovar`;
const MIN = 60_000;

describe('InactividadService (CU-09)', () => {
  let http: HttpTestingController;
  let sesion: SesionService;
  let navegar: ReturnType<typeof vi.spyOn>;
  let abrir: ReturnType<typeof vi.fn>;
  let cerrarDialogo: ReturnType<typeof vi.fn>;
  let respuestas: Subject<RespuestaInactividad | undefined>;

  const guardar = (clave: string, valor: number) => localStorage.setItem(clave, String(valor));
  const leer = (clave: string) => Number(localStorage.getItem(clave));

  /** Prepara el almacenamiento, arranca el servicio y deja correr los efectos. */
  function iniciar(opciones: { actividad?: number; renovacion?: number } = {}): void {
    const ahora = Date.now();
    localStorage.setItem(CLAVE_TOKEN, 'abc');
    guardar(CLAVE_ULTIMA_ACTIVIDAD, opciones.actividad ?? ahora);
    guardar(CLAVE_ULTIMA_RENOVACION, opciones.renovacion ?? ahora);

    respuestas = new Subject();
    cerrarDialogo = vi.fn(() => {
      respuestas.next(undefined);
      respuestas.complete();
    });
    abrir = vi.fn(() => ({ afterClosed: () => respuestas.asObservable(), close: cerrarDialogo }));

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([autenticacionInterceptor])),
        provideHttpClientTesting(),
        { provide: MatDialog, useValue: { open: abrir } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionService);
    navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    TestBed.inject(InactividadService);
    TestBed.tick();
  }

  const actividad = () => document.dispatchEvent(new Event('click'));
  const avanzar = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
  };
  const otraPestana = (clave: string, valor: number | null) => {
    if (valor === null) {
      localStorage.removeItem(clave);
    } else {
      guardar(clave, valor);
    }
    window.dispatchEvent(
      new StorageEvent('storage', { key: clave, newValue: valor === null ? null : String(valor) }),
    );
  };

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
    vi.setSystemTime(new Date('2026-10-18T12:00:00Z'));
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    vi.useRealTimers();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('renovación', () => {
    it('con actividad y 5 minutos o más desde la última renovación, renueva ya', async () => {
      iniciar({ renovacion: Date.now() - 6 * MIN });
      actividad();
      const req = http.expectOne(URL_RENOVAR);
      expect(req.request.method).toBe('POST');
      expect(req.request.headers.get('Authorization')).toBe('Bearer abc');
      req.flush({ token: 'nuevo', expiraEn: 'x' });
      await avanzar(0);
      expect(sesion.token()).toBe('nuevo');
      expect(localStorage.getItem(CLAVE_TOKEN)).toBe('nuevo');
      expect(leer(CLAVE_ULTIMA_RENOVACION)).toBe(Date.now());
    });

    it('con actividad reciente de la renovación, la difiere hasta cumplir 5 minutos', async () => {
      iniciar({ renovacion: Date.now() - 1 * MIN });
      actividad();
      http.expectNone(URL_RENOVAR);
      await avanzar(3 * MIN);
      http.expectNone(URL_RENOVAR);
      await avanzar(1 * MIN);
      http.expectOne(URL_RENOVAR).flush({ token: 'nuevo', expiraEn: 'x' });
      await avanzar(0);
      expect(sesion.token()).toBe('nuevo');
    });

    it('varios eventos de actividad seguidos no duplican la renovación', async () => {
      iniciar({ renovacion: Date.now() - 1 * MIN });
      actividad();
      actividad();
      actividad();
      await avanzar(4 * MIN);
      http.expectOne(URL_RENOVAR).flush({ token: 'nuevo', expiraEn: 'x' });
      await avanzar(0);
    });

    it('mucha actividad durante una renovación lenta produce una sola petición', async () => {
      iniciar({ renovacion: Date.now() - 6 * MIN });
      for (let i = 0; i < 60; i++) {
        document.dispatchEvent(new Event('mousemove'));
        await avanzar(16);
      }
      const req = http.expectOne(URL_RENOVAR);
      await avanzar(2_000);
      actividad();
      http.expectNone(URL_RENOVAR);
      req.flush({ token: 'nuevo', expiraEn: 'x' });
      await avanzar(0);
      expect(sesion.token()).toBe('nuevo');
      // Ya renovada, la actividad siguiente espera al intervalo de 5 minutos.
      actividad();
      http.expectNone(URL_RENOVAR);
    });

    it('sin actividad no renueva', async () => {
      iniciar({ renovacion: Date.now() - 6 * MIN });
      await avanzar(20 * MIN);
      http.expectNone(URL_RENOVAR);
      expect(sesion.token()).toBe('abc');
    });

    it('la actividad se escribe como máximo una vez cada 5 segundos', async () => {
      iniciar({ renovacion: Date.now() });
      await avanzar(10_000);
      const escritura = vi.spyOn(Storage.prototype, 'setItem');
      actividad();
      actividad();
      const llamadas = escritura.mock.calls.filter(([clave]) => clave === CLAVE_ULTIMA_ACTIVIDAD);
      expect(llamadas.length).toBe(1);
      expect(leer(CLAVE_ULTIMA_ACTIVIDAD)).toBe(Date.now());
    });

    it('un 401 al renovar cierra la sesión', async () => {
      iniciar({ renovacion: Date.now() - 6 * MIN });
      actividad();
      http
        .expectOne(URL_RENOVAR)
        .flush({ codigo: 'NO_AUTENTICADO' }, { status: 401, statusText: 'Unauthorized' });
      await avanzar(0);
      expect(sesion.token()).toBeNull();
      expect(localStorage.getItem(CLAVE_TOKEN)).toBeNull();
      expect(navegar).toHaveBeenCalledWith('/iniciar-sesion');
    });

    it('sin conexión al renovar no cierra la sesión', async () => {
      iniciar({ renovacion: Date.now() - 6 * MIN });
      actividad();
      http.expectOne(URL_RENOVAR).error(new ProgressEvent('error'));
      await avanzar(0);
      expect(sesion.token()).toBe('abc');
      expect(navegar).not.toHaveBeenCalled();
    });

    it('sin sesión no escucha la actividad', async () => {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          provideHttpClient(withInterceptors([autenticacionInterceptor])),
          provideHttpClientTesting(),
          { provide: MatDialog, useValue: { open: vi.fn() } },
        ],
      });
      http = TestBed.inject(HttpTestingController);
      TestBed.inject(InactividadService);
      TestBed.tick();
      actividad();
      await avanzar(40 * MIN);
      http.expectNone(URL_RENOVAR);
    });
  });

  describe('cierre por inactividad', () => {
    it('el diálogo aparece a los 29 minutos y la sesión se cierra a los 30', async () => {
      iniciar({ renovacion: Date.now() - 20 * MIN });
      await avanzar(28 * MIN + 45_000);
      expect(abrir).not.toHaveBeenCalled();
      await avanzar(15_000);
      expect(abrir).toHaveBeenCalledTimes(1);
      expect(sesion.token()).toBe('abc');

      await avanzar(1 * MIN);
      expect(sesion.token()).toBeNull();
      expect(sesion.usuario()).toBeNull();
      expect(sesion.motivoCierre()).toBe('inactividad');
      expect(navegar).toHaveBeenCalledWith('/iniciar-sesion');
      expect(localStorage.getItem(CLAVE_TOKEN)).toBeNull();
      expect(localStorage.getItem(CLAVE_ULTIMA_ACTIVIDAD)).toBeNull();
      expect(localStorage.getItem(CLAVE_ULTIMA_RENOVACION)).toBeNull();
      // El diálogo no queda abierto tras el cierre.
      expect(cerrarDialogo).toHaveBeenCalled();
    });

    it('la actividad antes de los 29 minutos reinicia el plazo', async () => {
      iniciar();
      await avanzar(25 * MIN);
      actividad();
      http.expectOne(URL_RENOVAR).flush({ token: 'n2', expiraEn: 'x' });
      await avanzar(20 * MIN);
      expect(abrir).not.toHaveBeenCalled();
      expect(sesion.token()).toBe('n2');
    });

    it('al cargar con actividad de hace más de 30 minutos, cierra la sesión', () => {
      iniciar({ actividad: Date.now() - 31 * MIN });
      expect(sesion.token()).toBeNull();
      expect(sesion.motivoCierre()).toBe('inactividad');
      expect(navegar).toHaveBeenCalledWith('/iniciar-sesion');
    });

    it('al cargar con 29 minutos o más de inactividad abre el diálogo', () => {
      iniciar({ actividad: Date.now() - 29 * MIN - 30_000 });
      expect(sesion.token()).toBe('abc');
      expect(abrir).toHaveBeenCalledTimes(1);
    });

    it('la actividad de otra pestaña (storage) mantiene viva la sesión', async () => {
      iniciar();
      await avanzar(28 * MIN);
      otraPestana(CLAVE_ULTIMA_ACTIVIDAD, Date.now());
      await avanzar(10 * MIN);
      expect(abrir).not.toHaveBeenCalled();
      expect(sesion.token()).toBe('abc');
    });

    it('el cierre se reinicia al volver a iniciar sesión', async () => {
      iniciar({ actividad: Date.now() - 31 * MIN });
      expect(sesion.token()).toBeNull();
      sesion.iniciarConRespuesta({
        token: 'otro',
        expiraEn: 'x',
        usuario: {
          id: 'u1',
          usuario: 'ana.p',
          correo: 'a@a.co',
          tipo: 'CLIENTE',
          estado: 'ACTIVO',
          nombres: 'Ana',
          apellidos: 'Pérez',
          imagenPerfil: null,
        },
      });
      TestBed.tick();
      await avanzar(10 * MIN);
      expect(sesion.token()).toBe('otro');
    });
  });

  describe('diálogo «Tu sesión está por cerrarse»', () => {
    it('mientras está abierto, la actividad pasiva se ignora', async () => {
      iniciar({ renovacion: Date.now() - 20 * MIN });
      await avanzar(29 * MIN);
      expect(abrir).toHaveBeenCalledTimes(1);
      const antes = leer(CLAVE_ULTIMA_ACTIVIDAD);
      actividad();
      document.dispatchEvent(new Event('mousemove'));
      document.dispatchEvent(new Event('keydown'));
      expect(leer(CLAVE_ULTIMA_ACTIVIDAD)).toBe(antes);
      http.expectNone(URL_RENOVAR);
    });

    it('«Seguir conectado» renueva, cuenta como actividad y avisa a las otras pestañas', async () => {
      iniciar({ renovacion: Date.now() - 20 * MIN });
      await avanzar(29 * MIN);
      respuestas.next('seguir');
      respuestas.complete();
      await avanzar(0);
      expect(leer(CLAVE_AVISO_INACTIVIDAD)).toBe(Date.now());
      expect(leer(CLAVE_ULTIMA_ACTIVIDAD)).toBe(Date.now());
      http.expectOne(URL_RENOVAR).flush({ token: 'nuevo', expiraEn: 'x' });
      await avanzar(0);
      expect(sesion.token()).toBe('nuevo');

      // La sesión sigue: no se cierra a los 30 minutos desde el inicio.
      await avanzar(2 * MIN);
      expect(sesion.token()).toBe('nuevo');
      expect(navegar).not.toHaveBeenCalled();
    });

    it('un evento storage de otra pestaña cierra el diálogo (sin cerrar la sesión)', async () => {
      iniciar({ renovacion: Date.now() - 20 * MIN });
      await avanzar(29 * MIN);
      expect(abrir).toHaveBeenCalledTimes(1);

      otraPestana(CLAVE_ULTIMA_ACTIVIDAD, Date.now());
      otraPestana(CLAVE_AVISO_INACTIVIDAD, Date.now());
      expect(cerrarDialogo).toHaveBeenCalledTimes(1);
      await avanzar(0);
      expect(sesion.token()).toBe('abc');
      expect(navegar).not.toHaveBeenCalled();

      // Pasado otro minuto sigue con sesión (la actividad ajena la mantiene).
      await avanzar(1 * MIN);
      expect(sesion.token()).toBe('abc');
    });

    it('«Cerrar sesión» cierra la sesión', async () => {
      iniciar({ renovacion: Date.now() - 20 * MIN });
      await avanzar(29 * MIN);
      respuestas.next('cerrar');
      respuestas.complete();
      await avanzar(0);
      expect(sesion.token()).toBeNull();
      expect(sesion.motivoCierre()).toBe('manual');
      expect(navegar).toHaveBeenCalledWith('/iniciar-sesion');
    });

    it('no abre un segundo diálogo mientras hay uno abierto', async () => {
      iniciar({ renovacion: Date.now() - 20 * MIN });
      await avanzar(29 * MIN + 30_000);
      expect(abrir).toHaveBeenCalledTimes(1);
    });
  });
});
