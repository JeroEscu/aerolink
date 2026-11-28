import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { NoticiasApiService } from './noticias-api.service';

describe('NoticiasApiService', () => {
  let servicio: NoticiasApiService;
  let http: HttpTestingController;
  const cuerpo = { elementos: [], total: 0, pagina: 2, tamano: 10 };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(NoticiasApiService);
    http = TestBed.inject(HttpTestingController);
  });

  it('listar() hace GET /noticias con la página y sin tipo', async () => {
    const promesa = servicio.listar(2);
    const peticion = http.expectOne((r) => r.url === `${environment.apiUrl}/noticias`);
    expect(peticion.request.params.get('pagina')).toBe('2');
    expect(peticion.request.params.has('tipo')).toBe(false);
    peticion.flush(cuerpo);
    expect(await promesa).toEqual(cuerpo);
    http.verify();
  });

  it('listar() con tipo null no envía tipo', async () => {
    const promesa = servicio.listar(1, null);
    const peticion = http.expectOne((r) => r.url === `${environment.apiUrl}/noticias`);
    expect(peticion.request.params.has('tipo')).toBe(false);
    peticion.flush(cuerpo);
    await promesa;
  });

  it('listar() con tipo lo envía en la consulta', async () => {
    const promesa = servicio.listar(1, 'PROMOCION');
    const peticion = http.expectOne((r) => r.url === `${environment.apiUrl}/noticias`);
    expect(peticion.request.params.get('tipo')).toBe('PROMOCION');
    peticion.flush(cuerpo);
    await promesa;
  });
});
