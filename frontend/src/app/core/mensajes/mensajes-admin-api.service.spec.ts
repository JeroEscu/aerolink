import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { MensajesAdminApiService } from './mensajes-admin-api.service';

describe('MensajesAdminApiService', () => {
  let servicio: MensajesAdminApiService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/admin/mensajes`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(MensajesAdminApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('bandeja() hace GET con el estado y la página', async () => {
    const promesa = servicio.bandeja('RESPONDIDO', 2);
    const peticion = http.expectOne((r) => r.url === base);
    expect(peticion.request.method).toBe('GET');
    expect(peticion.request.params.get('estado')).toBe('RESPONDIDO');
    expect(peticion.request.params.get('pagina')).toBe('2');
    peticion.flush({ elementos: [], total: 0, pagina: 2, tamano: 10 });
    expect((await promesa).pagina).toBe(2);
  });

  it('pendientes() hace GET /admin/mensajes/pendientes', async () => {
    const promesa = servicio.pendientes();
    const peticion = http.expectOne(`${base}/pendientes`);
    expect(peticion.request.method).toBe('GET');
    peticion.flush({ cantidad: 12 });
    expect(await promesa).toEqual({ cantidad: 12 });
  });

  it('abrir() hace GET /admin/mensajes/:id', async () => {
    const promesa = servicio.abrir('m1');
    http.expectOne(`${base}/m1`).flush({ mensaje: { id: 'm1' }, cliente: {}, muro: [] });
    expect((await promesa).mensaje.id).toBe('m1');
  });

  it('responder() hace POST /admin/mensajes/:id/respuesta con el texto sin espacios en los extremos', async () => {
    const promesa = servicio.responder('m1', '  Listo \n');
    const peticion = http.expectOne(`${base}/m1/respuesta`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ contenido: 'Listo' });
    peticion.flush({ id: 'm1' });
    expect(await promesa).toEqual({ id: 'm1' });
  });

  it('marcar() hace POST /admin/mensajes/:id/marca sin cuerpo útil', async () => {
    const promesa = servicio.marcar('m1');
    const peticion = http.expectOne(`${base}/m1/marca`);
    expect(peticion.request.method).toBe('POST');
    peticion.flush({ id: 'm1' });
    expect(await promesa).toEqual({ id: 'm1' });
  });
});
