import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { UbicacionesApiService } from './ubicaciones-api.service';

const BASE = `${environment.apiUrl}/ubicaciones`;
const lista = [{ codigo: '66', nombre: 'Risaralda' }];

describe('UbicacionesApiService', () => {
  let servicio: UbicacionesApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(UbicacionesApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('pide países, departamentos y municipios a sus rutas', async () => {
    const p = servicio.paises();
    http.expectOne(`${BASE}/paises`).flush(lista);
    expect(await p).toEqual(lista);

    const d = servicio.departamentos();
    http.expectOne(`${BASE}/departamentos`).flush(lista);
    expect(await d).toEqual(lista);

    const m = servicio.municipios('66');
    const req = http.expectOne(`${BASE}/departamentos/66/municipios`);
    expect(req.request.method).toBe('GET');
    req.flush([{ codigo: '66682', nombre: 'Santa Rosa de Cabal' }]);
    expect((await m)[0].codigo).toBe('66682');
  });

  it('la segunda llamada al mismo departamento no hace otra petición', async () => {
    const primera = servicio.municipios('66');
    http.expectOne(`${BASE}/departamentos/66/municipios`).flush(lista);
    await primera;
    expect(await servicio.municipios('66')).toEqual(lista);
    http.expectNone(`${BASE}/departamentos/66/municipios`);
  });

  it('otro departamento sí hace su propia petición', async () => {
    const a = servicio.municipios('66');
    http.expectOne(`${BASE}/departamentos/66/municipios`).flush(lista);
    await a;
    const b = servicio.municipios('05');
    http.expectOne(`${BASE}/departamentos/05/municipios`).flush([]);
    expect(await b).toEqual([]);
  });

  it('un error no queda guardado: la siguiente llamada vuelve a pedir', async () => {
    const fallida = servicio.paises();
    http.expectOne(`${BASE}/paises`).flush({}, { status: 500, statusText: 'Error' });
    await expect(fallida).rejects.toBeTruthy();

    const reintento = servicio.paises();
    http.expectOne(`${BASE}/paises`).flush(lista);
    expect(await reintento).toEqual(lista);
  });
});
