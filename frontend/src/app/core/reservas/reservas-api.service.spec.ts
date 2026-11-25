import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { ViajeroEntrada } from '../modelos/reserva';
import { ReservasApiService } from './reservas-api.service';

const viajero: ViajeroEntrada = {
  tipoDocumento: 'CEDULA_CIUDADANIA',
  documento: '1088254763',
  nombres: 'Camila',
  apellidos: 'Restrepo',
  fechaNacimiento: '1990-05-04',
  genero: 'FEMENINO',
  telefono: '3001234567',
  correo: 'camila@example.test',
  nombreContacto: 'Julián Restrepo',
  telefonoContacto: '3109876543',
};

describe('ReservasApiService', () => {
  let servicio: ReservasApiService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/reservas`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(ReservasApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('cotizar() hace POST /reservas/cotizacion con el cuerpo tal cual', async () => {
    const pedido = { pasajeros: 2, vuelos: [{ codigo: 1001, clase: 'ECONOMICA' as const }] };
    const promesa = servicio.cotizar(pedido);
    const peticion = http.expectOne(`${base}/cotizacion`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual(pedido);
    peticion.flush({ vuelos: [], total: '420000' });
    expect((await promesa).total).toBe('420000');
  });

  it('validarViajeros() hace POST /reservas/validacion-viajeros con vuelos y viajeros', async () => {
    const promesa = servicio.validarViajeros([1001, 1002], [viajero]);
    const peticion = http.expectOne(`${base}/validacion-viajeros`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ vuelos: [1001, 1002], viajeros: [viajero] });
    peticion.flush(null, { status: 204, statusText: 'No Content' });
    await expect(promesa).resolves.toBeNull();
  });

  it('confirmar() hace POST /reservas con el precio que vio el cliente', async () => {
    const pedido = {
      vuelos: [{ codigo: 1001, clase: 'PRIMERA' as const, precioTiquete: '400000' }],
      viajeros: [viajero],
    };
    const promesa = servicio.confirmar(pedido);
    const peticion = http.expectOne(base);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual(pedido);
    peticion.flush({ reservas: [] }, { status: 201, statusText: 'Created' });
    expect(await promesa).toEqual({ reservas: [] });
  });

  it('listar() hace GET /reservas con la página', async () => {
    const promesa = servicio.listar(2);
    const peticion = http.expectOne((r) => r.url === base);
    expect(peticion.request.method).toBe('GET');
    expect(peticion.request.params.get('pagina')).toBe('2');
    peticion.flush({ elementos: [], total: 12, pagina: 2, tamano: 10 });
    expect((await promesa).total).toBe(12);
  });

  it('listarCompras() hace GET /compras con la página', async () => {
    const promesa = servicio.listarCompras(2);
    const peticion = http.expectOne((r) => r.url === `${environment.apiUrl}/compras`);
    expect(peticion.request.method).toBe('GET');
    expect(peticion.request.params.get('pagina')).toBe('2');
    peticion.flush({ elementos: [], total: 12, pagina: 2, tamano: 10 });
    expect((await promesa).total).toBe(12);
  });

  it('listarHistorial() hace GET /historial con la página', async () => {
    const promesa = servicio.listarHistorial(3);
    const peticion = http.expectOne((r) => r.url === `${environment.apiUrl}/historial`);
    expect(peticion.request.method).toBe('GET');
    expect(peticion.request.params.get('pagina')).toBe('3');
    peticion.flush({ elementos: [], total: 27, pagina: 3, tamano: 10 });
    expect((await promesa).total).toBe(27);
  });

  it('detalle() hace GET /reservas/:id', async () => {
    const promesa = servicio.detalle('abc-123');
    const peticion = http.expectOne(`${base}/abc-123`);
    expect(peticion.request.method).toBe('GET');
    peticion.flush({ id: 'abc-123' });
    expect((await promesa).id).toBe('abc-123');
  });

  it('cancelar() hace POST /reservas/:id/cancelacion sin cuerpo', async () => {
    const promesa = servicio.cancelar('abc-123');
    const peticion = http.expectOne(`${base}/abc-123/cancelacion`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toBeNull();
    peticion.flush({ id: 'abc-123', etiqueta: 'CANCELADA', puedeCancelar: false });
    expect((await promesa).etiqueta).toBe('CANCELADA');
  });

  it('cancelarCompra() hace POST /compras/:id/cancelacion sin cuerpo', async () => {
    const promesa = servicio.cancelarCompra('abc-123');
    const peticion = http.expectOne(`${environment.apiUrl}/compras/abc-123/cancelacion`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toBeNull();
    peticion.flush({
      compra: { id: 'abc-123', etiqueta: 'CANCELADA' },
      reintegro: { monto: '306000', tarjeta: { tipo: 'DEBITO', ultimos4: '4417' } },
    });
    expect((await promesa).reintegro.monto).toBe('306000');
  });

  it('obtenerSolucion() hace GET /reservas/:id/solucion', async () => {
    const promesa = servicio.obtenerSolucion('abc-123');
    const peticion = http.expectOne(`${base}/abc-123/solucion`);
    expect(peticion.request.method).toBe('GET');
    peticion.flush({ idReserva: 'abc-123', codigoReserva: 'R000500', viajeros: [] });
    expect((await promesa).codigoReserva).toBe('R000500');
  });

  it('confirmarSolucion() hace POST /reservas/:id/solucion con la lista de soluciones', async () => {
    const soluciones = [
      { idTiquete: 't1', tipo: 'REPROGRAMAR' as const, codigoVueloNuevo: 1021 },
      { idTiquete: 't2', tipo: 'REINTEGRAR' as const },
    ];
    const promesa = servicio.confirmarSolucion('abc-123', soluciones);
    const peticion = http.expectOne(`${base}/abc-123/solucion`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ soluciones });
    peticion.flush({ idReserva: 'abc-123', codigoReserva: 'R000500', totalReembolsado: '180000' });
    expect((await promesa).totalReembolsado).toBe('180000');
  });
});
