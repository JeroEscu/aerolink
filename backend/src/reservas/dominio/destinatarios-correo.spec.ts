import { destinatariosCompra } from './destinatarios-correo';

describe('destinatariosCompra (K6, L3)', () => {
  it('el comprador y cada viajero distinto', () => {
    expect(
      destinatariosCompra('ana@correo.co', ['luis@correo.co', 'eva@correo.co']),
    ).toEqual({
      comprador: 'ana@correo.co',
      viajeros: ['luis@correo.co', 'eva@correo.co'],
    });
  });

  it('una dirección repetida entre viajeros sale una sola vez', () => {
    expect(
      destinatariosCompra('ana@correo.co', ['luis@correo.co', 'luis@correo.co'])
        .viajeros,
    ).toEqual(['luis@correo.co']);
  });

  it('compara sin mayúsculas ni espacios', () => {
    expect(
      destinatariosCompra('ana@correo.co', [
        ' Luis@Correo.co',
        'luis@correo.CO ',
      ]).viajeros,
    ).toEqual([' Luis@Correo.co']);
  });

  it('un viajero con la dirección del comprador no recibe uno aparte', () => {
    expect(
      destinatariosCompra('ana@correo.co', [
        ' ANA@correo.co',
        'luis@correo.co',
      ]),
    ).toEqual({
      comprador: 'ana@correo.co',
      viajeros: ['luis@correo.co'],
    });
  });

  it('sin viajeros, solo el comprador', () => {
    expect(destinatariosCompra('ana@correo.co', [])).toEqual({
      comprador: 'ana@correo.co',
      viajeros: [],
    });
  });
});
