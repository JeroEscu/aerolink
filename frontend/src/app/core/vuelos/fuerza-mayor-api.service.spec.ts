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

  it('confirmar() hace POST solo con version y motivo', async () => {
    const promesa = servicio.confirmar(1005, { version: 2, motivo: 'HUELGA' });
    const peticion = controlador.expectOne(URL);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ version: 2, motivo: 'HUELGA' });
    peticion.flush({ codigo: 1005, estado: 'CANCELADO', compradoresAvisados: 2 });
    const resultado = await promesa;
    expect(resultado.estado).toBe('CANCELADO');
    expect(resultado.compradoresAvisados).toBe(2);
  });

  it('confirmar() con «Otro» envía otroMotivo', async () => {
    const promesa = servicio.confirmar(1005, {
      version: 2,
      motivo: 'OTRO',
      otroMotivo: 'Cierre por la visita oficial',
    });
    const peticion = controlador.expectOne(URL);
    expect(peticion.request.body).toEqual({
      version: 2,
      motivo: 'OTRO',
      otroMotivo: 'Cierre por la visita oficial',
    });
    peticion.flush({ codigo: 1005, estado: 'CANCELADO' });
    await promesa;
  });

  it('propaga el error de HTTP', async () => {
    const promesa = servicio.confirmar('abc', { version: 1, motivo: 'HUELGA' });
    controlador
      .expectOne(`${environment.apiUrl}/admin/vuelos/abc/fuerza-mayor`)
      .flush({ codigo: 'NO_ENCONTRADO' }, { status: 404, statusText: 'Not Found' });
    await expect(promesa).rejects.toMatchObject({ status: 404 });
  });
});
