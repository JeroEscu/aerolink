import { TestBed } from '@angular/core/testing';
import { ContinuacionCarrito, VueloContinuacion } from '../../core/modelos/carrito';
import { ViajeroEntrada } from '../../core/modelos/reserva';
import { RecorridoCarritoService } from './recorrido-carrito.service';

const hora = {
  instante: '2026-11-21T12:00:00.000Z',
  fecha: '21/11/2026',
  hora: '08:10',
  ciudad: 'X',
  zona: 'UTC-5',
};

function vuelo(codigo: number, idItem: string, pasajeros: number): VueloContinuacion {
  return {
    codigo,
    tipo: 'NACIONAL',
    origen: 'A',
    destino: 'B',
    salida: hora,
    llegada: hora,
    duracionMinutos: 60,
    clase: 'ECONOMICA',
    precioTiquete: '100000',
    porcentajeDescuento: 0,
    subtotal: String(100000 * pasajeros),
    vencimientoEstimado: '2026-11-22T12:00:00.000Z',
    idItem,
    pasajeros,
  };
}

const viajero = (documento: string): ViajeroEntrada => ({
  tipoDocumento: 'CEDULA_CIUDADANIA',
  documento,
  nombres: 'Camila',
  apellidos: 'Restrepo',
  fechaNacimiento: '1990-05-04',
  genero: 'FEMENINO',
  telefono: '3001234567',
  correo: 'camila@example.test',
  nombreContacto: 'Julián',
  telefonoContacto: '3109876543',
});

const COT: ContinuacionCarrito = {
  vuelos: [vuelo(1056, 'i1', 2), vuelo(1055, 'i2', 2), vuelo(1001, 'i3', 1)],
  total: '500000',
};

describe('RecorridoCarritoService (N1, N2, N6)', () => {
  let servicio: RecorridoCarritoService;

  beforeEach(() => {
    servicio = TestBed.inject(RecorridoCarritoService);
  });

  it('empieza vacío', () => {
    expect(servicio.cotizacion()).toBeNull();
    expect(servicio.estanTodosLosViajeros()).toBe(false);
  });

  it('iniciar() guarda la cotización y descarta los viajeros de un recorrido anterior', () => {
    servicio.iniciar(COT);
    servicio.guardarViajeros('i1', [viajero('1'), viajero('2')]);
    servicio.iniciar(COT);
    expect(servicio.viajerosDe('i1')).toBeNull();
    expect(servicio.erroresPendientes()).toEqual([]);
  });

  it('actualizarCotizacion() conserva los viajeros', () => {
    servicio.iniciar(COT);
    servicio.guardarViajeros('i1', [viajero('1'), viajero('2')]);
    servicio.actualizarCotizacion({ ...COT, total: '600000' });
    expect(servicio.cotizacion()?.total).toBe('600000');
    expect(servicio.viajerosDe('i1')).toHaveLength(2);
  });

  it('estanTodosLosViajeros() pide los de cada vuelo con la cantidad de sus pasajeros', () => {
    servicio.iniciar(COT);
    servicio.guardarViajeros('i1', [viajero('1'), viajero('2')]);
    servicio.guardarViajeros('i2', [viajero('1'), viajero('2')]);
    expect(servicio.estanTodosLosViajeros()).toBe(false);
    servicio.guardarViajeros('i3', [viajero('9'), viajero('8')]);
    expect(servicio.estanTodosLosViajeros()).toBe(false);
    servicio.guardarViajeros('i3', [viajero('9')]);
    expect(servicio.estanTodosLosViajeros()).toBe(true);
  });

  describe('vuelosReutilizables (N2: solo con la misma cantidad de pasajeros)', () => {
    beforeEach(() => servicio.iniciar(COT));

    it('el primer vuelo no tiene anteriores', () => {
      expect(servicio.vuelosReutilizables(0)).toEqual([]);
    });

    it('un vuelo anterior sin viajeros guardados no se ofrece', () => {
      expect(servicio.vuelosReutilizables(1)).toEqual([]);
    });

    it('un vuelo anterior con viajeros y los mismos pasajeros se ofrece', () => {
      servicio.guardarViajeros('i1', [viajero('1'), viajero('2')]);
      expect(servicio.vuelosReutilizables(1).map((v) => v.codigo)).toEqual([1056]);
    });

    it('con distinta cantidad de pasajeros no se ofrece', () => {
      servicio.guardarViajeros('i1', [viajero('1'), viajero('2')]);
      servicio.guardarViajeros('i2', [viajero('1'), viajero('2')]);
      // El tercero tiene 1 pasajero y los anteriores 2.
      expect(servicio.vuelosReutilizables(2)).toEqual([]);
    });
  });

  it('tomarErrores() entrega los de un ítem una sola vez y deja los demás', () => {
    servicio.iniciar(COT);
    servicio.erroresPendientes.set([
      { idItem: 'i1', campo: 'viajeros.0.documento', mensaje: 'Ya tiene tiquete.' },
      { idItem: 'i2', campo: 'viajeros', mensaje: 'Falta un adulto.' },
    ]);
    expect(servicio.tomarErrores('i1')).toHaveLength(1);
    expect(servicio.tomarErrores('i1')).toEqual([]);
    expect(servicio.tomarErrores('i2')).toHaveLength(1);
  });

  it('limpiar() deja todo vacío', () => {
    servicio.iniciar(COT);
    servicio.guardarViajeros('i1', [viajero('1')]);
    servicio.limpiar();
    expect(servicio.cotizacion()).toBeNull();
    expect(servicio.viajeros().size).toBe(0);
  });
});
