import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { FuerzaMayorApiService } from './fuerza-mayor-api.service';

const URL = `${environment.apiUrl}/admin/vuelos/1005/fuerza-mayor`;

describe('FuerzaMayorApiService', () => {
  let servicio: FuerzaMayorApiService;
  let controlador: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(FuerzaMayorApiService);
    controlador = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controlador.verify());

  it('obtener() pide la pantalla del vuelo', async () => {
    const promesa = servicio.obtener('1005');
    const peticion = controlador.expectOne(URL);
    expect(peticion.request.method).toBe('GET');
    peticion.flush({ vuelo: { codigo: 1005 } });
    expect(await promesa).toEqual({ vuelo: { codigo: 1005 } });
  });

  it('confirmar() hace POST con version, motivo y resoluciones', async () => {
    const datos = {
      version: 2,
      motivo: 'Cierre del aeropuerto',
      resoluciones: [
        { idTiquete: 't1', tipo: 'REPROGRAMAR' as const, codigoVueloNuevo: 1020 },
        { idTiquete: 't2', tipo: 'REINTEGRAR' as const },
      ],
    };
    const promesa = servicio.confirmar(1005, datos);
    const peticion = controlador.expectOne(URL);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual(datos);
    peticion.flush({ codigo: 1005, estado: 'CANCELADO' });
    expect((await promesa).estado).toBe('CANCELADO');
  });

  it('propaga el error de HTTP', async () => {
    const promesa = servicio.obtener('abc');
    controlador
      .expectOne(`${environment.apiUrl}/admin/vuelos/abc/fuerza-mayor`)
      .flush({ codigo: 'NO_ENCONTRADO' }, { status: 404, statusText: 'Not Found' });
    await expect(promesa).rejects.toMatchObject({ status: 404 });
  });
});
