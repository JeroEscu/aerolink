import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { PagosApiService } from './pagos-api.service';

const respuesta = { compras: [], total: '636000', tarjeta: { tipo: 'DEBITO', ultimos4: '4417' } };

describe('PagosApiService', () => {
  let servicio: PagosApiService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/pagos`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(PagosApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('pagarCarrito() hace POST /pagos/carrito', async () => {
    const pedido = { idTarjeta: 't1', items: [{ id: 'a', precioTiquete: '1', viajeros: [] }] };
    const promesa = servicio.pagarCarrito(pedido);
    const peticion = http.expectOne(`${base}/carrito`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual(pedido);
    peticion.flush(respuesta);
    expect((await promesa).total).toBe('636000');
  });

  it('pagarDirecto() hace POST /pagos/directo', async () => {
    const pedido = {
      idTarjeta: 't1',
      vuelos: [{ codigo: 1056, clase: 'ECONOMICA' as const, precioTiquete: '165000' }],
      viajeros: [],
    };
    const promesa = servicio.pagarDirecto(pedido);
    const peticion = http.expectOne(`${base}/directo`);
    expect(peticion.request.body).toEqual(pedido);
    peticion.flush(respuesta);
    expect((await promesa).tarjeta.ultimos4).toBe('4417');
  });

  it('pagarReservas() hace POST /pagos/reservas', async () => {
    const pedido = { idTarjeta: 't1', reservas: ['r1', 'r2'] };
    const promesa = servicio.pagarReservas(pedido);
    const peticion = http.expectOne(`${base}/reservas`);
    expect(peticion.request.body).toEqual(pedido);
    peticion.flush(respuesta);
    await promesa;
  });
});
