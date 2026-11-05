import { precioConPromocion } from './precio';

describe('precioConPromocion', () => {
  // Misma tabla que backend/test/precio.e2e-spec.ts: costo, porcentaje, final esperado.
  it.each([
    [205001, 15, 174251], // 174.250,85 redondeado
    [1000010, 15, 850009], // 850.008,5: el .5 sube
    [210000, 25, 157500],
    [480000, 25, 360000],
    [100000, 1, 99000],
    [100000, 90, 10000],
    [99999, 50, 50000], // 49.999,5: el .5 sube
  ])('costo %i con %i %% queda en %i', (costo, porcentaje, esperado) => {
    expect(precioConPromocion(costo, porcentaje)).toBe(esperado);
  });

  it('sin porcentaje devuelve el costo base', () => {
    expect(precioConPromocion(210000, null)).toBe(210000);
  });
});
