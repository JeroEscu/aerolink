import { TestBed } from '@angular/core/testing';
import { Cotizacion, ViajeroEntrada } from '../../core/modelos/reserva';
import { PedidoRecorrido } from './parametros-recorrido';
import { RecorridoReservaService } from './recorrido-reserva.service';

const pedido: PedidoRecorrido = {
  pasajeros: 1,
  vuelos: [{ codigo: 1001, clase: 'ECONOMICA' }],
  volver: '/vuelos',
};
const cotizacion = { vuelos: [], total: '210000' } as Cotizacion;
const viajero = { documento: '1088254763' } as ViajeroEntrada;

describe('RecorridoReservaService', () => {
  let servicio: RecorridoReservaService;

  beforeEach(() => {
    servicio = TestBed.inject(RecorridoReservaService);
  });

  it('empieza vacío', () => {
    expect(servicio.pedido()).toBeNull();
    expect(servicio.cotizacion()).toBeNull();
    expect(servicio.viajeros()).toBeNull();
    expect(servicio.tieneCotizacionDe(pedido)).toBe(false);
  });

  it('iniciar guarda el viaje y su cotización y descarta viajeros anteriores', () => {
    servicio.guardarViajeros([viajero]);
    servicio.iniciar(pedido, cotizacion);
    expect(servicio.pedido()).toEqual(pedido);
    expect(servicio.cotizacion()).toBe(cotizacion);
    expect(servicio.viajeros()).toBeNull();
    expect(servicio.tieneCotizacionDe(pedido)).toBe(true);
    expect(servicio.tieneCotizacionDe({ ...pedido, pasajeros: 2 })).toBe(false);
  });

  it('actualizarCotizacion conserva los viajeros', () => {
    servicio.iniciar(pedido, cotizacion);
    servicio.guardarViajeros([viajero]);
    const nueva = { vuelos: [], total: '189000' } as Cotizacion;
    servicio.actualizarCotizacion(nueva);
    expect(servicio.cotizacion()).toBe(nueva);
    expect(servicio.viajeros()).toEqual([viajero]);
  });

  it('tomarErrores entrega los errores una sola vez', () => {
    servicio.erroresPendientes.set([{ campo: 'viajeros.0.documento', mensaje: 'Repetido' }]);
    expect(servicio.tomarErrores()).toEqual([
      { campo: 'viajeros.0.documento', mensaje: 'Repetido' },
    ]);
    expect(servicio.tomarErrores()).toEqual([]);
  });

  it('limpiar lo vacía todo', () => {
    servicio.iniciar(pedido, cotizacion);
    servicio.guardarViajeros([viajero]);
    servicio.erroresPendientes.set([{ campo: 'viajeros', mensaje: 'x' }]);
    servicio.limpiar();
    expect(servicio.pedido()).toBeNull();
    expect(servicio.cotizacion()).toBeNull();
    expect(servicio.viajeros()).toBeNull();
    expect(servicio.erroresPendientes()).toEqual([]);
  });
});
