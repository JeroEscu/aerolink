import {
  CODIGOS_MOTIVO,
  MOTIVOS_FUERZA_MAYOR,
  textoMotivo,
} from './motivos-fuerza-mayor';

describe('motivos de fuerza mayor (E5)', () => {
  it('son 8, en el orden de E5, con sus textos exactos', () => {
    expect(CODIGOS_MOTIVO.map((c) => [c, MOTIVOS_FUERZA_MAYOR[c]])).toEqual([
      ['CONDICIONES_METEOROLOGICAS', 'Condiciones meteorológicas adversas'],
      ['FALLA_TECNICA', 'Falla técnica o mantenimiento no programado'],
      ['CIERRE_AEROPUERTO', 'Cierre del aeropuerto o del espacio aéreo'],
      ['ORDEN_AUTORIDAD', 'Orden de una autoridad aeronáutica'],
      ['HUELGA', 'Huelga o paro del personal'],
      ['EMERGENCIA_SEGURIDAD', 'Emergencia de seguridad'],
      ['DESASTRE_NATURAL', 'Desastre natural'],
      ['OTRO', 'Otro'],
    ]);
  });

  it('los códigos van en MAYÚSCULAS sin tildes (NOM-2)', () => {
    for (const codigo of CODIGOS_MOTIVO) {
      expect(codigo).toMatch(/^[A-Z_]+$/);
    }
  });

  describe('textoMotivo', () => {
    it.each(CODIGOS_MOTIVO.filter((c) => c !== 'OTRO'))(
      '%s devuelve el texto de la lista',
      (codigo) => {
        expect(textoMotivo(codigo)).toBe(MOTIVOS_FUERZA_MAYOR[codigo]);
      },
    );

    it('ignora el texto libre si el motivo no es «Otro»', () => {
      expect(textoMotivo('HUELGA', 'Otro texto cualquiera')).toBe(
        'Huelga o paro del personal',
      );
    });

    it('«Otro» devuelve el texto escrito, recortado', () => {
      expect(textoMotivo('OTRO', '  Cierre por la visita oficial ')).toBe(
        'Cierre por la visita oficial',
      );
    });

    it.each([undefined, null, '', '   '])(
      '«Otro» sin texto (%p) es un error de programación',
      (otro) => {
        expect(() => textoMotivo('OTRO', otro)).toThrow();
      },
    );
  });
});
