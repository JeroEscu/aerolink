import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { Billetera, Tarjeta } from '../modelos/billetera';
import { BilleteraApiService } from './billetera-api.service';

describe('BilleteraApiService', () => {
  let servicio: BilleteraApiService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/billetera`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(BilleteraApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('consultar() hace GET /billetera', async () => {
    const promesa = servicio.consultar();
    const peticion = http.expectOne(base);
    expect(peticion.request.method).toBe('GET');
    const cuerpo: Billetera = { menorDeEdad: false, tarjetas: [] };
    peticion.flush(cuerpo);
    expect(await promesa).toEqual(cuerpo);
  });

  it('registrar() hace POST /billetera/tarjetas con el cuerpo tal cual', async () => {
    const datos = {
      tipo: 'CREDITO' as const,
      numero: '5412750012349032',
      mesVencimiento: 3,
      anioVencimiento: 2029,
      titular: 'Camila Restrepo',
      saldoInicial: 320000,
    };
    const promesa = servicio.registrar(datos);
    const peticion = http.expectOne(`${base}/tarjetas`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual(datos);
    const tarjeta: Tarjeta = {
      id: 'a',
      tipo: 'CREDITO',
      ultimos4: '9032',
      titular: 'Camila Restrepo',
      vencimiento: '2029-03',
      vencida: false,
      saldo: '320000',
    };
    peticion.flush(tarjeta, { status: 201, statusText: 'Created' });
    expect(await promesa).toEqual(tarjeta);
  });

  it('recargar() hace POST /billetera/tarjetas/:id/recargas con { monto }', async () => {
    const promesa = servicio.recargar('t-1', 100000);
    const peticion = http.expectOne(`${base}/tarjetas/t-1/recargas`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ monto: 100000 });
    const cuerpo = { tarjeta: {}, movimiento: {} };
    peticion.flush(cuerpo, { status: 201, statusText: 'Created' });
    expect(await promesa).toEqual(cuerpo);
  });
});
