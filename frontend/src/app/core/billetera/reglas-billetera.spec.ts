import {
  disponibleParaRecargar,
  errorDeVencimiento,
  MENSAJE_ELEGIR_VENCIMIENTO,
  MENSAJE_TARJETA_VENCIDA,
  montoRecargaValido,
  saldoInicialValido,
  ultimoDiaDelMes,
  ultimos4,
  vencimientoPasado,
  vencimientoValido,
} from './reglas-billetera';

// Misma tabla de casos que backend/src/finanzas/dominio/reglas-billetera.spec.ts (plan 016 §4).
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

  it('ultimos4', () => {
    expect(ultimos4('4000000000001234')).toBe('1234');
  });

  // Solo del frontend: el texto que se muestra para cada caso.
  it('errorDeVencimiento da los mensajes de HU20-V3', () => {
    const hoy = '2026-11-18';
    expect(errorDeVencimiento(2026, 3, hoy)).toBe(MENSAJE_TARJETA_VENCIDA);
    expect(errorDeVencimiento(2047, 1, hoy)).toBe('Elige un año hasta 2046.');
    expect(errorDeVencimiento(2030, 0, hoy)).toBe(MENSAJE_ELEGIR_VENCIMIENTO);
    expect(errorDeVencimiento(2026, 11, hoy)).toBeNull();
    expect(errorDeVencimiento(2046, 12, hoy)).toBeNull();
  });
});
