import { convertToParamMap } from '@angular/router';
import {
  mismoViaje,
  parametrosRecorrido,
  pedidoDeUrl,
  PedidoRecorrido,
  volverValido,
} from './parametros-recorrido';

const URL_RESUMEN = '/vuelos?viaje=IDA_Y_VUELTA&ida=1056&vuelta=1055';

const idaYVuelta: PedidoRecorrido = {
  pasajeros: 3,
  vuelos: [
    { codigo: 1056, clase: 'ECONOMICA' },
    { codigo: 1055, clase: 'PRIMERA' },
  ],
  volver: URL_RESUMEN,
};

describe('parámetros del recorrido de reserva', () => {
  it('parametrosRecorrido y pedidoDeUrl son inversas (ida y vuelta)', () => {
    const params = parametrosRecorrido(idaYVuelta);
    expect(params).toEqual({
      ida: '1056',
      claseIda: 'ECONOMICA',
      vuelta: '1055',
      claseVuelta: 'PRIMERA',
      pasajeros: '3',
      volver: URL_RESUMEN,
    });
    expect(pedidoDeUrl(convertToParamMap(params))).toEqual(idaYVuelta);
  });

  it('con un solo vuelo no lleva vuelta ni claseVuelta', () => {
    const solo: PedidoRecorrido = {
      pasajeros: 1,
      vuelos: [{ codigo: 1001, clase: 'PRIMERA' }],
      volver: '/vuelos?viaje=SOLO_IDA&ida=1001',
    };
    const params = parametrosRecorrido(solo);
    expect(Object.keys(params)).toEqual(['ida', 'claseIda', 'pasajeros', 'volver']);
    expect(pedidoDeUrl(convertToParamMap(params))).toEqual(solo);
  });

  it.each([
    ['sin ida', { claseIda: 'ECONOMICA', pasajeros: '2' }],
    ['ida que no es un número', { ida: 'abc', claseIda: 'ECONOMICA', pasajeros: '2' }],
    ['ida en cero', { ida: '0', claseIda: 'ECONOMICA', pasajeros: '2' }],
    ['clase inválida', { ida: '1001', claseIda: 'VIP', pasajeros: '2' }],
    ['sin clase', { ida: '1001', pasajeros: '2' }],
    ['sin pasajeros', { ida: '1001', claseIda: 'ECONOMICA' }],
    ['pasajeros en 0', { ida: '1001', claseIda: 'ECONOMICA', pasajeros: '0' }],
    ['pasajeros en 6', { ida: '1001', claseIda: 'ECONOMICA', pasajeros: '6' }],
    ['vuelta sin clase', { ida: '1001', claseIda: 'ECONOMICA', pasajeros: '2', vuelta: '1002' }],
    [
      'clase de vuelta sin vuelta',
      { ida: '1001', claseIda: 'ECONOMICA', pasajeros: '2', claseVuelta: 'PRIMERA' },
    ],
    [
      'vuelta igual a la ida',
      {
        ida: '1001',
        claseIda: 'ECONOMICA',
        pasajeros: '2',
        vuelta: '1001',
        claseVuelta: 'PRIMERA',
      },
    ],
  ])('es inválida: %s', (_descripcion, params) => {
    expect(pedidoDeUrl(convertToParamMap(params))).toBeNull();
  });

  it('volver solo se acepta si empieza por /vuelos', () => {
    expect(volverValido(URL_RESUMEN)).toBe(URL_RESUMEN);
    expect(volverValido('/vuelos')).toBe('/vuelos');
    expect(volverValido('/vuelos/1001')).toBe('/vuelos/1001');
    expect(volverValido('https://malo.example/vuelos')).toBe('/vuelos');
    expect(volverValido('//malo.example')).toBe('/vuelos');
    expect(volverValido('/perfil')).toBe('/vuelos');
    expect(volverValido('/vuelosx')).toBe('/vuelos');
    expect(volverValido(null)).toBe('/vuelos');
  });

  it('pedidoDeUrl sustituye un volver ajeno por /vuelos', () => {
    const params = convertToParamMap({
      ida: '1001',
      claseIda: 'ECONOMICA',
      pasajeros: '1',
      volver: 'https://malo.example',
    });
    expect(pedidoDeUrl(params)?.volver).toBe('/vuelos');
  });

  it('mismoViaje compara vuelos, clases y pasajeros, no el volver', () => {
    expect(mismoViaje(idaYVuelta, { ...idaYVuelta, volver: '/vuelos' })).toBe(true);
    expect(mismoViaje(idaYVuelta, { ...idaYVuelta, pasajeros: 2 })).toBe(false);
    expect(
      mismoViaje(idaYVuelta, {
        ...idaYVuelta,
        vuelos: [idaYVuelta.vuelos[0], { codigo: 1055, clase: 'ECONOMICA' }],
      }),
    ).toBe(false);
    expect(mismoViaje(idaYVuelta, { ...idaYVuelta, vuelos: [idaYVuelta.vuelos[0]] })).toBe(false);
  });
});
