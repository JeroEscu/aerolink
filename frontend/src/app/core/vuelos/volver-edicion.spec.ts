import { destinoEdicion } from './volver-edicion';

describe('destinoEdicion', () => {
  it.each([
    [
      'la ficha del mismo código con su origen',
      { volverA: '/vuelos/1040', volverFicha: '/admin/vuelos?pagina=2' },
      1040,
      true,
      '/vuelos/1040',
      { volverA: '/admin/vuelos?pagina=2' },
    ],
    [
      'la ficha del mismo código sin origen',
      { volverA: '/vuelos/1040' },
      '1040',
      true,
      '/vuelos/1040',
      { volverA: undefined },
    ],
    [
      'la ficha de otro código',
      { volverA: '/vuelos/1041' },
      1040,
      false,
      '/admin/vuelos',
      undefined,
    ],
    [
      'una ficha con parámetros',
      { volverA: '/vuelos/1040?x=1' },
      1040,
      false,
      '/admin/vuelos',
      undefined,
    ],
    [
      'una URL externa',
      { volverA: 'https://ejemplo.com/vuelos/1040' },
      1040,
      false,
      '/admin/vuelos',
      undefined,
    ],
    [
      'la lista',
      { volverA: '/admin/vuelos?estado=PROGRAMADO' },
      1040,
      false,
      '/admin/vuelos',
      undefined,
    ],
    ['un valor que no es texto', { volverA: 1040 }, 1040, false, '/admin/vuelos', undefined],
    ['sin estado', null, 1040, false, '/admin/vuelos', undefined],
    ['un estado que no es objeto', 'x', 1040, false, '/admin/vuelos', undefined],
  ] as [string, unknown, number | string, boolean, string, unknown][])(
    'con %s',
    (_nombre, estado, codigo, desdeFicha, url, state) => {
      expect(destinoEdicion(estado, codigo)).toEqual({ desdeFicha, url, state });
    },
  );
});
