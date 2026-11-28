import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { MensajesApiService } from './mensajes-api.service';

describe('MensajesApiService', () => {
  let servicio: MensajesApiService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/mensajes`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(MensajesApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('apertura() hace POST /mensajes/apertura', async () => {
    const promesa = servicio.apertura();
    const peticion = http.expectOne(`${base}/apertura`);
    expect(peticion.request.method).toBe('POST');
    peticion.flush({ mensajes: [], pendientes: 0 });
    expect(await promesa).toEqual({ mensajes: [], pendientes: 0 });
  });

  it('enviar() hace POST /mensajes con el contenido sin espacios en los extremos', async () => {
    const promesa = servicio.enviar('  Hola \n');
    const peticion = http.expectOne(base);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ contenido: 'Hola' });
    peticion.flush({ id: 'm1' });
    expect(await promesa).toEqual({ id: 'm1' });
  });

  it('noVistas() hace GET /mensajes/no-vistas', async () => {
    const promesa = servicio.noVistas();
    const peticion = http.expectOne(`${base}/no-vistas`);
    expect(peticion.request.method).toBe('GET');
    peticion.flush({ cantidad: 2 });
    expect(await promesa).toEqual({ cantidad: 2 });
  });
});
