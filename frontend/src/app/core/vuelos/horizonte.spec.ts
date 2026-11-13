import { HORIZONTE_MAXIMO_DIAS, mensajeFueraDeRango, rangoFechasVuelo } from './horizonte';

describe('rangoFechasVuelo', () => {
  it('usa 365 días de horizonte', () => {
    expect(HORIZONTE_MAXIMO_DIAS).toBe(365);
  });

  it('va de hoy en Colombia a hoy + 365 días', () => {
    const { min, max } = rangoFechasVuelo(new Date('2026-11-13T15:00:00Z'));
    expect(min).toEqual(new Date(2026, 10, 13));
    expect(max).toEqual(new Date(2027, 10, 13));
  });

  it('con UTC ya en D + 1, el primer día sigue siendo el de Colombia (A3.3)', () => {
    // 2026-11-14 03:00 UTC = 2026-11-13 22:00 en Colombia (UTC-5).
    const { min, max } = rangoFechasVuelo(new Date('2026-11-14T03:00:00Z'));
    expect(min).toEqual(new Date(2026, 10, 13));
    expect(max).toEqual(new Date(2027, 10, 13));
  });

  it('cuenta los días reales en año bisiesto', () => {
    const { min, max } = rangoFechasVuelo(new Date('2027-06-01T12:00:00Z'));
    expect(min).toEqual(new Date(2027, 5, 1));
    expect(max).toEqual(new Date(2028, 4, 31));
  });
});

describe('mensajeFueraDeRango', () => {
  it('nombra el último día elegible', () => {
    expect(mensajeFueraDeRango(new Date(2027, 10, 13))).toBe(
      'Elige una fecha entre hoy y el 13/11/2027.',
    );
  });
});
