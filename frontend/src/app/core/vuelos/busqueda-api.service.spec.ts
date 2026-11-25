import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { CRITERIOS_VACIOS, PaginaBusqueda } from '../modelos/busqueda';
import { BusquedaApiService } from './busqueda-api.service';

const URL = `${environment.apiUrl}/vuelos`;
const VACIA: PaginaBusqueda = { elementos: [], total: 0, pagina: 1, tamano: 10 };

describe('BusquedaApiService', () => {
  let servicio: BusquedaApiService;
  let controlador: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(BusquedaApiService);
    controlador = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controlador.verify());

  it('sin criterios pide /vuelos sin parámetros', async () => {
    const promesa = servicio.buscar(CRITERIOS_VACIOS, 'SALIDA', 1);
    const peticion = controlador.expectOne((r) => r.url === URL);
    expect(peticion.request.method).toBe('GET');
    expect(peticion.request.params.keys()).toEqual([]);
    peticion.flush(VACIA);
    expect(await promesa).toEqual(VACIA);
  });

  it('envía solo los criterios con valor, el orden y la página', async () => {
    const promesa = servicio.buscar(
      {
        ...CRITERIOS_VACIOS,
        origen: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b',
        precioMinimo: 100000,
        precioMaximo: 500000,
        clase: 'PRIMERA',
        pasajeros: 3,
      },
      'PRECIO_ASC',
      2,
    );
    const peticion = controlador.expectOne((r) => r.url === URL);
    const p = peticion.request.params;
    expect(p.get('origen')).toBe('3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b');
    expect(p.get('precioMinimo')).toBe('100000');
    expect(p.get('precioMaximo')).toBe('500000');
    expect(p.get('clase')).toBe('PRIMERA');
    expect(p.get('pasajeros')).toBe('3');
    expect(p.get('orden')).toBe('PRECIO_ASC');
    expect(p.get('pagina')).toBe('2');
    expect(p.has('destino')).toBe(false);
    expect(p.has('regreso')).toBe(false);
    peticion.flush(VACIA);
    await promesa;
  });

  it('consultar envía los parámetros tal cual (regresoDe, tamano)', async () => {
    const promesa = servicio.consultar({
      regresoDe: '101',
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-01',
      tamano: '1',
    });
    const peticion = controlador.expectOne((r) => r.url === URL);
    expect(peticion.request.method).toBe('GET');
    expect(peticion.request.params.keys().sort()).toEqual([
      'fechaDesde',
      'fechaHasta',
      'regresoDe',
      'tamano',
    ]);
    expect(peticion.request.params.get('regresoDe')).toBe('101');
    expect(peticion.request.params.get('tamano')).toBe('1');
    peticion.flush(VACIA);
    expect(await promesa).toEqual(VACIA);
  });

  it('propaga el error de HTTP', async () => {
    const promesa = servicio.buscar(CRITERIOS_VACIOS, 'SALIDA', 1);
    controlador
      .expectOne((r) => r.url === URL)
      .flush({ mensaje: 'x' }, { status: 429, statusText: 'Too Many Requests' });
    await expect(promesa).rejects.toBeInstanceOf(HttpErrorResponse);
  });
});
