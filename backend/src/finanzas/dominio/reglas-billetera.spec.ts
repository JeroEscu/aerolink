import {
  disponibleParaRecargar,
  esMenor,
  montoRecargaValido,
  saldoInicialValido,
  ultimoDiaDelMes,
  ultimos4,
  vencimientoPasado,
  vencimientoValido,
} from './reglas-billetera';

describe('reglas de la billetera', () => {
  it.each([
    [2026, 2, '2026-02-28'],
    [2028, 2, '2028-02-29'],
    [2100, 2, '2100-02-28'],
    [2026, 4, '2026-04-30'],
    [2026, 12, '2026-12-31'],
  ])('ultimoDiaDelMes(%i, %i) = %s', (a, m, esperado) => {
    expect(ultimoDiaDelMes(a, m)).toBe(esperado);
  });

  it.each([
    [2026, 11, true], // mes actual
    [2026, 10, false], // mes anterior
    [2025, 12, false],
    [2026, 12, true],
    [2046, 12, true], // diciembre del año + 20
    [2047, 1, false],
    [2030, 0, false],
    [2030, 13, false],
    [2030.5, 1, false],
  ])('vencimientoValido(%d, %d, hoy 2026-11-18) = %s', (a, m, e) => {
    expect(vencimientoValido(a, m, '2026-11-18')).toBe(e);
  });

  it('vencimientoPasado compara contra el último día del mes', () => {
    expect(vencimientoPasado(2026, 11, '2026-11-30')).toBe(false);
    expect(vencimientoPasado(2026, 11, '2026-12-01')).toBe(true);
  });

  it.each([
    [9_999, false],
    [10_000, true],
    [50_000_000, true],
    [50_000_001, false],
    [10_000.5, false],
    ['10000', false],
    [NaN, false],
  ])('montoRecargaValido(%p) = %s', (n, e) => {
    expect(montoRecargaValido(n)).toBe(e);
  });

  it.each([
    [0, true],
    [1, false],
    [9_999, false],
    [10_000, true],
    [50_000_000, true],
    [50_000_001, false],
    [-10_000, false],
  ])('saldoInicialValido(%p) = %s', (n, e) => {
    expect(saldoInicialValido(n)).toBe(e);
  });

  it('disponibleParaRecargar usa enteros exactos', () => {
    expect(disponibleParaRecargar('0')).toBe('999999999');
    expect(disponibleParaRecargar('999950000')).toBe('49999');
    expect(disponibleParaRecargar('999999999')).toBe('0');
  });

  it('esMenor: cumplir 18 hoy en Colombia ya no es menor', () => {
    const ahora = new Date('2026-11-18T15:00:00Z');
    expect(esMenor('2008-11-18', ahora)).toBe(false);
    expect(esMenor('2008-11-19', ahora)).toBe(true);
    expect(esMenor('1990-05-20', ahora)).toBe(false);
  });

  it('ultimos4', () => {
    expect(ultimos4('4000000000001234')).toBe('1234');
  });
});
