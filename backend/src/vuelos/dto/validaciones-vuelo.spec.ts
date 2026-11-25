import { esCostoVuelo, esTipoVuelo, esVersion } from './validaciones-vuelo';

describe('validaciones de vuelo', () => {
  it('esVersion exige un entero positivo', () => {
    expect(esVersion('1')).toBe(true);
    expect(esVersion('42')).toBe(true);
    for (const malo of ['0', '-1', '1.5', 'a', '', 3, undefined]) {
      expect(esVersion(malo)).toBe(false);
    }
  });

  it('esTipoVuelo y esCostoVuelo', () => {
    expect(esTipoVuelo('NACIONAL')).toBe(true);
    expect(esTipoVuelo('nacional')).toBe(false);
    expect(esCostoVuelo('99999999')).toBe(true);
    expect(esCostoVuelo('100000000')).toBe(false);
    expect(esCostoVuelo('0')).toBe(false);
    expect(esCostoVuelo('10.5')).toBe(false);
  });
});
