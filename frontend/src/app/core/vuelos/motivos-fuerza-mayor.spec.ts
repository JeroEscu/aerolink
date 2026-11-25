import {
  LISTA_MOTIVOS,
  MOTIVOS_FUERZA_MAYOR,
  OTRO_MOTIVO_MAXIMO,
  OTRO_MOTIVO_MINIMO,
} from './motivos-fuerza-mayor';

describe('motivos de fuerza mayor (misma tabla que el backend)', () => {
  it('son los 8 de E5, en ese orden y con esos textos', () => {
    expect(LISTA_MOTIVOS.map((m) => [m.codigo, m.texto])).toEqual([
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

  it('«Otro» es el último y su texto escrito va de 10 a 300 caracteres', () => {
    expect(LISTA_MOTIVOS.at(-1)?.codigo).toBe('OTRO');
    expect(MOTIVOS_FUERZA_MAYOR.OTRO).toBe('Otro');
    expect([OTRO_MOTIVO_MINIMO, OTRO_MOTIVO_MAXIMO]).toEqual([10, 300]);
  });
});
