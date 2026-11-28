import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { codigoDeError, mensajeDeError } from '../errores/error-api';
import { CheckInApiService } from './check-in-api.service';
import { resumenCheckin } from './check-in-prueba';

describe('CheckInApiService', () => {
  let servicio: CheckInApiService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/check-in`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(CheckInApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('buscar() hace POST /check-in/rapido sin cabecera de token', async () => {
    const promesa = servicio.buscar({ codigoReserva: 'R000123', documento: '1088000002' });
    const peticion = http.expectOne(`${base}/rapido`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ codigoReserva: 'R000123', documento: '1088000002' });
    expect(peticion.request.headers.has('X-Checkin-Token')).toBe(false);
    peticion.flush(resumenCheckin());
    expect((await promesa).reserva.codigo).toBe('R000123');
  });

  it('abrirCompra() hace GET /compras/:id/check-in', async () => {
    const promesa = servicio.abrirCompra('c1');
    const peticion = http.expectOne(`${environment.apiUrl}/compras/c1/check-in`);
    expect(peticion.request.method).toBe('GET');
    peticion.flush(resumenCheckin({ modalidad: 'IDENTIFICADO' }));
    expect((await promesa).modalidad).toBe('IDENTIFICADO');
  });

  it('iniciar() manda los bloques y el token en X-Checkin-Token, nunca en Authorization', async () => {
    const bloques = [{ idTiquete: 't1', documento: '1088000001', correo: 'a@correo.co' }];
    const promesa = servicio.iniciar('tok', bloques);
    const peticion = http.expectOne(`${base}/iniciar`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ bloques });
    expect(peticion.request.headers.get('X-Checkin-Token')).toBe('tok');
    expect(peticion.request.headers.has('Authorization')).toBe(false);
    peticion.flush({ token: 'nuevo', viajeros: [] });
    expect((await promesa).token).toBe('nuevo');
  });

  it('confirmar() hace POST /check-in/confirmar con el token', async () => {
    const promesa = servicio.confirmar('tok');
    const peticion = http.expectOne(`${base}/confirmar`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.headers.get('X-Checkin-Token')).toBe('tok');
    peticion.flush({ token: 'nuevo', viajeros: [] });
    expect((await promesa).token).toBe('nuevo');
  });

  it('mapa() y cambiarSilla() usan el tiquete y el token', async () => {
    const mapa = servicio.mapa('tok', 't1');
    const pMapa = http.expectOne(`${base}/tiquetes/t1/mapa`);
    expect(pMapa.request.method).toBe('GET');
    expect(pMapa.request.headers.get('X-Checkin-Token')).toBe('tok');
    pMapa.flush({ filas: [] });
    await mapa;

    const cambio = servicio.cambiarSilla('tok', 't1', '18D');
    const pCambio = http.expectOne(`${base}/tiquetes/t1/silla`);
    expect(pCambio.request.method).toBe('PUT');
    expect(pCambio.request.body).toEqual({ silla: '18D' });
    expect(pCambio.request.headers.get('X-Checkin-Token')).toBe('tok');
    pCambio.flush({ token: 'n', viajero: {} });
    await cambio;
  });

  it('descargarPasabordo() pide un Blob con el token', async () => {
    const promesa = servicio.descargarPasabordo('tok', 't1');
    const peticion = http.expectOne(`${base}/tiquetes/t1/pasabordo`);
    expect(peticion.request.responseType).toBe('blob');
    expect(peticion.request.headers.get('X-Checkin-Token')).toBe('tok');
    peticion.flush(new Blob(['%PDF'], { type: 'application/pdf' }));
    expect((await promesa).size).toBe(4);
  });

  it('descargarPasabordoComprador() usa la ruta del comprador, sin token de check-in', async () => {
    const promesa = servicio.descargarPasabordoComprador('c1', 't1');
    const peticion = http.expectOne(`${environment.apiUrl}/compras/c1/tiquetes/t1/pasabordo`);
    expect(peticion.request.responseType).toBe('blob');
    expect(peticion.request.headers.has('X-Checkin-Token')).toBe(false);
    peticion.flush(new Blob(['%PDF']));
    await promesa;
  });

  it('el error de una descarga se lee del Blob: el código y el mensaje llegan como en cualquier error', async () => {
    const promesa = servicio.descargarPasabordo('tok', 't1').catch((e: unknown) => e);
    const cuerpo = {
      estadoHttp: 409,
      codigo: 'CHECKIN_VENCIDO',
      mensaje: 'Tu check-in se venció.',
    };
    http
      .expectOne(`${base}/tiquetes/t1/pasabordo`)
      .flush(new Blob([JSON.stringify(cuerpo)], { type: 'application/json' }), {
        status: 409,
        statusText: 'Conflict',
      });
    const error = await promesa;
    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect(codigoDeError(error)).toBe('CHECKIN_VENCIDO');
    expect(mensajeDeError(error)).toBe('Tu check-in se venció.');
  });
});
