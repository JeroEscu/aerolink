import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { RecomendacionesApiService } from './recomendaciones-api.service';

describe('RecomendacionesApiService', () => {
  let servicio: RecomendacionesApiService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/recomendaciones`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(RecomendacionesApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('abrir() hace POST /recomendaciones/apertura', async () => {
    const cuerpo = { estado: 'CON_VUELOS', vuelos: [], nueva: true };
    const promesa = servicio.abrir();
    const peticion = http.expectOne(`${base}/apertura`);
    expect(peticion.request.method).toBe('POST');
    peticion.flush(cuerpo);
    expect(await promesa).toEqual(cuerpo);
  });

  it('actualizar() hace POST /recomendaciones/actualizacion', async () => {
    const cuerpo = { estado: 'SIN_VUELOS', vuelos: [], nueva: false };
    const promesa = servicio.actualizar();
    const peticion = http.expectOne(`${base}/actualizacion`);
    expect(peticion.request.method).toBe('POST');
    peticion.flush(cuerpo);
    expect(await promesa).toEqual(cuerpo);
  });

  it('seccion() hace POST /recomendaciones/seccion', async () => {
    const cuerpo = { aviso: true, vuelos: [] };
    const promesa = servicio.seccion();
    const peticion = http.expectOne(`${base}/seccion`);
    expect(peticion.request.method).toBe('POST');
    peticion.flush(cuerpo);
    expect(await promesa).toEqual(cuerpo);
  });

  it('aviso() hace GET /recomendaciones/aviso', async () => {
    const promesa = servicio.aviso();
    const peticion = http.expectOne(`${base}/aviso`);
    expect(peticion.request.method).toBe('GET');
    peticion.flush({ aviso: false });
    expect(await promesa).toEqual({ aviso: false });
  });
});
