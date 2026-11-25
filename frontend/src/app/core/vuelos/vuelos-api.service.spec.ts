import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { FILTROS_VACIOS, formatoDuracion, formatoPesos } from '../modelos/vuelo';
import { VuelosApiService } from './vuelos-api.service';

const URL = `${environment.apiUrl}/admin/vuelos`;

describe('VuelosApiService', () => {
  let servicio: VuelosApiService;
  let controlador: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    servicio = TestBed.inject(VuelosApiService);
    controlador = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controlador.verify());

  it('calcular() envía solo los parámetros con valor', async () => {
    const promesa = servicio.calcular({
      tipo: 'NACIONAL',
      idOrigen: 'o1',
      idDestino: 'd1',
      fecha: '',
      hora: '23:45',
    });
    const peticion = controlador.expectOne((r) => r.url === `${URL}/calculo`);
    expect(peticion.request.params.get('tipo')).toBe('NACIONAL');
    expect(peticion.request.params.get('idOrigen')).toBe('o1');
    expect(peticion.request.params.get('idDestino')).toBe('d1');
    expect(peticion.request.params.get('hora')).toBe('23:45');
    expect(peticion.request.params.has('fecha')).toBe(false);
    const calculo = {
      zonaOrigen: 'UTC-5',
      tipo: null,
      duracionMinutos: null,
      salida: null,
      llegada: null,
    };
    peticion.flush(calculo);
    expect(await promesa).toEqual(calculo);
  });

  it('programar() envía multipart con la imagen solo si hay', async () => {
    const promesa = servicio.programar({
      tipo: 'INTERNACIONAL',
      idOrigen: 'o1',
      idDestino: 'd1',
      fecha: '2026-11-20',
      hora: '23:45',
      costoEconomica: '3350000',
      costoPrimera: '7600000',
      imagen: new File(['x'], 'a.png', { type: 'image/png' }),
    });
    const peticion = controlador.expectOne(URL);
    expect(peticion.request.method).toBe('POST');
    const cuerpo = peticion.request.body as FormData;
    expect(cuerpo.get('tipo')).toBe('INTERNACIONAL');
    expect(cuerpo.get('fecha')).toBe('2026-11-20');
    expect(cuerpo.get('costoPrimera')).toBe('7600000');
    expect(cuerpo.get('imagen')).toBeInstanceOf(File);
    peticion.flush({ codigo: 1018 });
    await promesa;

    const sin = servicio.programar({
      tipo: 'INTERNACIONAL',
      idOrigen: 'o1',
      idDestino: 'd1',
      fecha: '2026-11-20',
      hora: '23:45',
      costoEconomica: '1',
      costoPrimera: '2',
      imagen: null,
    });
    const segunda = controlador.expectOne(URL);
    expect((segunda.request.body as FormData).has('imagen')).toBe(false);
    segunda.flush({ codigo: 1019 });
    await sin;
  });

  it('obtenerParaEditar() pide el vuelo del administrador', async () => {
    const promesa = servicio.obtenerParaEditar('1011');
    const peticion = controlador.expectOne(`${URL}/1011`);
    expect(peticion.request.method).toBe('GET');
    peticion.flush({ codigo: 1011 });
    expect(await promesa).toEqual({ codigo: 1011 });
  });

  it('editar() envía multipart solo con los campos definidos', async () => {
    const promesa = servicio.editar('1011', {
      version: 3,
      costoEconomica: '220000',
      quitarImagen: true,
    });
    const peticion = controlador.expectOne(`${URL}/1011`);
    expect(peticion.request.method).toBe('PATCH');
    const cuerpo = peticion.request.body as FormData;
    expect(cuerpo.get('version')).toBe('3');
    expect(cuerpo.get('costoEconomica')).toBe('220000');
    expect(cuerpo.get('quitarImagen')).toBe('true');
    expect(cuerpo.has('fecha')).toBe(false);
    expect(cuerpo.has('imagen')).toBe(false);
    peticion.flush({ codigo: 1011 });
    await promesa;
  });

  it('cancelar() envía la versión por POST y ventas() consulta los conteos', async () => {
    const cancelacion = servicio.cancelar(1011, 3);
    const peticion = controlador.expectOne(`${URL}/1011/cancelar`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ version: 3 });
    peticion.flush({ codigo: 1011, estado: 'CANCELADO', version: 4, promocionesDesactivadas: 0 });
    expect((await cancelacion).estado).toBe('CANCELADO');

    const ventas = servicio.ventas(1005);
    const consulta = controlador.expectOne(`${URL}/1005/ventas`);
    expect(consulta.request.method).toBe('GET');
    const cuerpo = {
      tiquetesPagados: 175,
      reservasSinPagar: 6,
      reservasPagadas: 40,
      sinVentana: false,
    };
    consulta.flush(cuerpo);
    expect(await ventas).toEqual(cuerpo);
  });

  it('listar() envía la página y los filtros elegidos', async () => {
    const promesa = servicio.listar(
      { ...FILTROS_VACIOS, estado: 'CANCELADO', fechaDesde: '2026-11-01' },
      3,
    );
    const peticion = controlador.expectOne((r) => r.url === URL);
    expect(peticion.request.params.get('pagina')).toBe('3');
    expect(peticion.request.params.get('estado')).toBe('CANCELADO');
    expect(peticion.request.params.get('fechaDesde')).toBe('2026-11-01');
    expect(peticion.request.params.has('tipo')).toBe(false);
    peticion.flush({ elementos: [], total: 0, pagina: 3, tamano: 10 });
    await promesa;
  });

  it('destacados() y ficha() hacen GET públicos', async () => {
    const lista = servicio.destacados();
    controlador.expectOne(`${environment.apiUrl}/vuelos/destacados`).flush([]);
    expect(await lista).toEqual([]);
    const una = servicio.ficha('1009');
    controlador.expectOne(`${environment.apiUrl}/vuelos/1009`).flush({ codigo: 1009 });
    expect(await una).toMatchObject({ codigo: 1009 });
  });

  it('ciudades() pide el catálogo una vez y reintenta si falla', async () => {
    const primera = servicio.ciudades();
    controlador
      .expectOne(`${environment.apiUrl}/ciudades`)
      .flush(null, { status: 500, statusText: 'Error' });
    await expect(primera).rejects.toBeDefined();
    const segunda = servicio.ciudades();
    const tercera = servicio.ciudades();
    controlador.expectOne(`${environment.apiUrl}/ciudades`).flush([]);
    expect(await segunda).toEqual([]);
    expect(await tercera).toEqual([]);
  });

  it('imagenGenerica() devuelve la URL de la imagen genérica', async () => {
    const url = servicio.imagenGenerica();
    controlador
      .expectOne(`${environment.apiUrl}/ciudades/imagen-generica`)
      .flush({ imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg' });
    expect(await url).toBe('http://localhost:3000/predeterminadas/vuelo1.jpg');
  });
});

describe('formatos de vuelo', () => {
  it('formatoPesos usa punto de miles', () => {
    expect(formatoPesos(3350000)).toBe('$3.350.000');
    expect(formatoPesos(190000)).toBe('$190.000');
  });

  it('formatoDuracion', () => {
    expect(formatoDuracion(665)).toBe('11 h 05 min');
    expect(formatoDuracion(45)).toBe('45 min');
    expect(formatoDuracion(120)).toBe('2 h');
  });
});
