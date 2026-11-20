import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { CarritoApiService } from './carrito-api.service';

describe('CarritoApiService', () => {
  let servicio: CarritoApiService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/carrito`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(CarritoApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('agregar() hace POST /carrito/items con los pasajeros y los vuelos', async () => {
    const pedido = { pasajeros: 2, vuelos: [{ codigo: 1056, clase: 'ECONOMICA' as const }] };
    const promesa = servicio.agregar(pedido);
    const peticion = http.expectOne(`${base}/items`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual(pedido);
    peticion.flush({ cantidad: 3 });
    expect(await promesa).toEqual({ cantidad: 3 });
  });

  it('cantidad() hace GET /carrito/cantidad', async () => {
    const promesa = servicio.cantidad();
    const peticion = http.expectOne(`${base}/cantidad`);
    expect(peticion.request.method).toBe('GET');
    peticion.flush({ cantidad: 2 });
    expect((await promesa).cantidad).toBe(2);
  });

  it('revisar() hace GET /carrito', async () => {
    const promesa = servicio.revisar();
    const peticion = http.expectOne(base);
    expect(peticion.request.method).toBe('GET');
    peticion.flush({ items: [], retirados: [] });
    expect(await promesa).toEqual({ items: [], retirados: [] });
  });

  it('cambiar() hace PATCH /carrito/items/:id solo con lo que cambió', async () => {
    const promesa = servicio.cambiar('i1', { pasajeros: 3 });
    const peticion = http.expectOne(`${base}/items/i1`);
    expect(peticion.request.method).toBe('PATCH');
    expect(peticion.request.body).toEqual({ pasajeros: 3 });
    peticion.flush({ id: 'i1' });
    expect((await promesa).id).toBe('i1');
  });

  it('quitar() y vaciar() hacen DELETE', async () => {
    const quitar = servicio.quitar('i1');
    const a = http.expectOne(`${base}/items/i1`);
    expect(a.request.method).toBe('DELETE');
    a.flush(null, { status: 204, statusText: 'No Content' });
    await quitar;

    const vaciar = servicio.vaciar();
    const b = http.expectOne(base);
    expect(b.request.method).toBe('DELETE');
    b.flush(null, { status: 204, statusText: 'No Content' });
    await vaciar;
  });

  it('continuar() hace POST /carrito/continuacion con los ids', async () => {
    const promesa = servicio.continuar(['a', 'b']);
    const peticion = http.expectOne(`${base}/continuacion`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ items: ['a', 'b'] });
    peticion.flush({ vuelos: [], total: '0' });
    expect((await promesa).total).toBe('0');
  });

  it('reservar() hace POST /carrito/reservas', async () => {
    const pedido = { items: [{ id: 'a', precioTiquete: '165000', viajeros: [] }] };
    const promesa = servicio.reservar(pedido);
    const peticion = http.expectOne(`${base}/reservas`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual(pedido);
    peticion.flush({ reservas: [] });
    expect((await promesa).reservas).toEqual([]);
  });
});
