import {
  esCostoVuelo,
  esPuerta,
  esTipoVuelo,
  esVersion,
  normalizarPuerta,
} from './validaciones-vuelo';

describe('validaciones de vuelo', () => {
  it('normalizarPuerta recorta, pasa a mayúsculas y la vacía es null', () => {
    expect(normalizarPuerta(' a3 ')).toBe('A3');
    expect(normalizarPuerta('')).toBeNull();
    expect(normalizarPuerta('   ')).toBeNull();
  });

  it('esPuerta acepta de 1 a 10 letras o números y rechaza espacios o símbolos', () => {
    expect(esPuerta('A3')).toBe(true);
    expect(esPuerta('ABCDE12345')).toBe(true);
    expect(esPuerta('B 12-A')).toBe(false);
    expect(esPuerta('ABCDE123456')).toBe(false);
    expect(esPuerta('')).toBe(false);
    expect(esPuerta(5)).toBe(false);
  });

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
