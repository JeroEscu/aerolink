import {
  esDireccionValida,
  esGeneroOtroValido,
  esLugarNacimientoValido,
  esNombrePersonaValido,
} from './datos-personales';

describe('datos personales', () => {
  describe('nombres y apellidos', () => {
    it.each([
      'Ana',
      'José Ángel',
      'Muñoz Peña',
      "O'Brien",
      'D’Artagnan',
      'Pérez-Gómez',
      'Ü',
      'A'.repeat(60),
    ])('acepta %s', (valor) => {
      expect(esNombrePersonaValido(valor)).toBe(true);
    });

    it.each([
      '',
      'A'.repeat(61),
      'Ana3',
      'Ana_Maria',
      'Ana.',
      '<script>',
      '-',
      "' '",
      'Ana\nPérez',
      'Анна',
    ])('rechaza %j', (valor) => {
      expect(esNombrePersonaValido(valor)).toBe(false);
    });

    it('rechaza lo que no es texto', () => {
      expect(esNombrePersonaValido(null)).toBe(false);
      expect(esNombrePersonaValido(5)).toBe(false);
    });
  });

  it('lugar de nacimiento: 2 a 100', () => {
    expect(esLugarNacimientoValido('A')).toBe(false);
    expect(esLugarNacimientoValido('Cali')).toBe(true);
    expect(esLugarNacimientoValido('x'.repeat(100))).toBe(true);
    expect(esLugarNacimientoValido('x'.repeat(101))).toBe(false);
  });

  it('dirección de facturación: 5 a 150', () => {
    expect(esDireccionValida('Cl 1')).toBe(false);
    expect(esDireccionValida('Cl 12')).toBe(true);
    expect(esDireccionValida('Calle 10 # 5-20, apto 301')).toBe(true);
    expect(esDireccionValida('x'.repeat(150))).toBe(true);
    expect(esDireccionValida('x'.repeat(151))).toBe(false);
    expect(esDireccionValida('Calle 10\u0000 5')).toBe(false);
  });

  it('género «Otro»: 1 a 40', () => {
    expect(esGeneroOtroValido('')).toBe(false);
    expect(esGeneroOtroValido('Fluido')).toBe(true);
    expect(esGeneroOtroValido('x'.repeat(40))).toBe(true);
    expect(esGeneroOtroValido('x'.repeat(41))).toBe(false);
  });
});
