import { TestBed } from '@angular/core/testing';
import { ContinuacionCarrito } from '../../core/modelos/carrito';
import { Cotizacion, ViajeroEntrada } from '../../core/modelos/reserva';
import { PagoEnCursoService } from './pago-en-curso.service';

const viajero = {
  tipoDocumento: 'CEDULA_CIUDADANIA',
  documento: '1',
  nombres: 'A',
  apellidos: 'B',
  fechaNacimiento: '1990-01-01',
  genero: 'FEMENINO',
  telefono: '3001234567',
  correo: 'a@example.test',
  nombreContacto: 'C',
  telefonoContacto: '3001234567',
} as ViajeroEntrada;

const cot = {
  vuelos: [{ idItem: 'i1', precioTiquete: '100' }],
  total: '200',
} as ContinuacionCarrito;

describe('PagoEnCursoService', () => {
  let s: PagoEnCursoService;

  beforeEach(() => (s = TestBed.inject(PagoEnCursoService)));

  it('empieza vacío', () => {
    expect(s.datos()).toBeNull();
    expect(s.origen()).toBeNull();
  });

  it('iniciarCarrito guarda la cotización y los viajeros de cada ítem', () => {
    s.iniciarCarrito(cot, new Map([['i1', [viajero]]]));
    expect(s.origen()).toBe('CARRITO');
    expect(s.itemsDelCarrito()).toEqual([{ id: 'i1', precioTiquete: '100', viajeros: [viajero] }]);
  });

  it('iniciarDirecto guarda el viaje, su cotización y los viajeros', () => {
    const c = { vuelos: [], total: '0' } as Cotizacion;
    s.iniciarDirecto(
      { pasajeros: 1, vuelos: [{ codigo: 1, clase: 'ECONOMICA' }], volver: '/vuelos' },
      c,
      [viajero],
    );
    expect(s.origen()).toBe('DIRECTO');
    expect(s.itemsDelCarrito()).toEqual([]);
  });

  it('iniciarReservas guarda los ids', () => {
    s.iniciarReservas(['a', 'b']);
    expect(s.datos()).toEqual({ origen: 'RESERVAS', ids: ['a', 'b'] });
  });

  it('limpiar() deja todo vacío, también la tarjeta preferida', () => {
    s.iniciarReservas(['a']);
    s.tarjetaPreferida.set('t');
    s.limpiar();
    expect(s.datos()).toBeNull();
    expect(s.tarjetaPreferida()).toBeNull();
  });
});
