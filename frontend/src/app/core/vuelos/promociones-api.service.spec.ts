import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { PromocionesApiService } from './promociones-api.service';

const URL = `${environment.apiUrl}/admin/vuelos/1009/promociones`;

describe('PromocionesApiService', () => {
  let servicio: PromocionesApiService;
  let controlador: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(PromocionesApiService);
    controlador = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controlador.verify());

  it('obtener() pide las promociones del vuelo', async () => {
    const promesa = servicio.obtener(1009);
    const peticion = controlador.expectOne(URL);
    expect(peticion.request.method).toBe('GET');
    peticion.flush({ codigo: 1009, promociones: [] });
    expect(await promesa).toEqual({ codigo: 1009, promociones: [] });
  });

  it('crear() envía solo el porcentaje, sin version', async () => {
    const promesa = servicio.crear(1009, 25);
    const peticion = controlador.expectOne(URL);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ porcentaje: 25 });
    peticion.flush({ id: 'p1', aplica: true });
    expect(await promesa).toEqual({ id: 'p1', aplica: true });
  });

  it('desactivar() hace POST sin cuerpo a /:id/desactivar', async () => {
    const promesa = servicio.desactivar(1009, 'p-1');
    const peticion = controlador.expectOne(`${URL}/p-1/desactivar`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toBeNull();
    peticion.flush({ id: 'p-1', codigo: 1009, precio: { porcentaje: null } });
    expect((await promesa).id).toBe('p-1');
  });

  it('propaga el error de HTTP', async () => {
    const promesa = servicio.obtener('abc');
    controlador
      .expectOne(`${environment.apiUrl}/admin/vuelos/abc/promociones`)
      .flush({ codigo: 'NO_ENCONTRADO' }, { status: 404, statusText: 'Not Found' });
    await expect(promesa).rejects.toMatchObject({ status: 404 });
  });
});
