import { encadenarSaldos } from './saldos';

describe('encadenarSaldos', () => {
  it('encadena el saldo posterior de cada movimiento', () => {
    expect(encadenarSaldos('1000', ['500', '-300', '200'])).toEqual([
      '1500',
      '1200',
      '1400',
    ]);
  });

  it('suma exacta con montos más grandes que Number.MAX_SAFE_INTEGER', () => {
    expect(
      encadenarSaldos('9007199254740993', ['9007199254740993', '1']),
    ).toEqual(['18014398509481986', '18014398509481987']);
  });

  it('sin movimientos devuelve una lista vacía', () => {
    expect(encadenarSaldos('10', [])).toEqual([]);
  });

  it('acepta quedar exactamente en cero', () => {
    expect(encadenarSaldos('100', ['-100'])).toEqual(['0']);
  });

  it('lanza error si un saldo posterior queda negativo', () => {
    expect(() => encadenarSaldos('100', ['-101'])).toThrow();
    expect(() => encadenarSaldos('100', ['-60', '-60'])).toThrow();
  });

  it('lanza error con un saldo inicial negativo o valores no enteros', () => {
    expect(() => encadenarSaldos('-1', [])).toThrow();
    expect(() => encadenarSaldos('10', ['1.5'])).toThrow();
    expect(() => encadenarSaldos('abc', [])).toThrow();
  });
});
