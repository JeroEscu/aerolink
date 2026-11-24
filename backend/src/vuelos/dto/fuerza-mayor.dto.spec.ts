import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CODIGOS_MOTIVO } from '../dominio/motivos-fuerza-mayor';
import {
  ConfirmarFuerzaMayorDto,
  MENSAJE_MOTIVO,
  MENSAJE_OTRO_MOTIVO,
  MENSAJE_OTRO_MOTIVO_PROHIBIDO,
} from './fuerza-mayor.dto';

const TEXTO_OTRO = 'Cierre por la visita oficial';

function validar(valores: Record<string, unknown>) {
  const dto = plainToInstance(ConfirmarFuerzaMayorDto, valores);
  const errores = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const mensajes: Record<string, string> = {};
  for (const e of errores) {
    if (e.constraints) {
      mensajes[e.property] = Object.values(e.constraints)[0];
    }
  }
  return { dto, mensajes };
}

const valido = (extra: Record<string, unknown> = {}) => ({
  version: 1,
  motivo: 'HUELGA',
  ...extra,
});

describe('ConfirmarFuerzaMayorDto (E5, E6)', () => {
  it.each(CODIGOS_MOTIVO.filter((c) => c !== 'OTRO'))(
    'acepta el motivo %s sin texto',
    (motivo) => {
      expect(validar(valido({ motivo })).mensajes).toEqual({});
    },
  );

  it('acepta «Otro» con su texto y lo recorta antes de contar', () => {
    const { dto, mensajes } = validar(
      valido({ motivo: 'OTRO', otroMotivo: `   ${TEXTO_OTRO}  ` }),
    );
    expect(mensajes).toEqual({});
    expect(dto.otroMotivo).toBe(TEXTO_OTRO);
  });

  it.each([
    ['10 caracteres exactos', '1234567890', true],
    ['300 caracteres exactos', 'a'.repeat(300), true],
    ['9 caracteres', '123456789', false],
    ['301 caracteres', 'a'.repeat(301), false],
    ['9 caracteres con espacios alrededor', '   123456789   ', false],
    ['vacío', '', false],
    ['solo espacios', '            ', false],
  ])('«Otro» con %s', (_nombre, texto, ok) => {
    const { mensajes } = validar(valido({ motivo: 'OTRO', otroMotivo: texto }));
    expect(mensajes).toEqual(ok ? {} : { otroMotivo: MENSAJE_OTRO_MOTIVO });
  });

  it('«Otro» sin texto o con un texto que no es cadena es un error en otroMotivo', () => {
    expect(validar(valido({ motivo: 'OTRO' })).mensajes).toEqual({
      otroMotivo: MENSAJE_OTRO_MOTIVO,
    });
    expect(
      validar(valido({ motivo: 'OTRO', otroMotivo: 12345678901 })).mensajes,
    ).toEqual({ otroMotivo: MENSAJE_OTRO_MOTIVO });
  });

  it('con un motivo de la lista el texto está prohibido', () => {
    expect(
      validar(valido({ motivo: 'HUELGA', otroMotivo: TEXTO_OTRO })).mensajes,
    ).toEqual({ otroMotivo: MENSAJE_OTRO_MOTIVO_PROHIBIDO });
  });

  it.each([
    ['un texto libre', 'Tormenta en la ruta'],
    ['el texto de la lista', 'Huelga o paro del personal'],
    ['minúsculas', 'huelga'],
    ['vacío', ''],
    ['un número', 3],
    ['nulo', null],
  ])('rechaza un motivo que es %s', (_nombre, motivo) => {
    expect(validar(valido({ motivo })).mensajes).toEqual({
      motivo: MENSAJE_MOTIVO,
    });
  });

  it('sin motivo es un error solo en motivo (no se valida otroMotivo)', () => {
    expect(validar({ version: 1 }).mensajes).toEqual({
      motivo: MENSAJE_MOTIVO,
    });
  });

  it.each([0, -1, 1.5, '1', null, 2147483648])(
    'rechaza la versión %p',
    (version) => {
      expect(Object.keys(validar(valido({ version })).mensajes)).toEqual([
        'version',
      ]);
    },
  );

  it('rechaza campos no declarados, como las resoluciones de la 011 (DAT-5)', () => {
    expect(validar(valido({ resoluciones: [] })).mensajes).toHaveProperty(
      'resoluciones',
    );
    expect(validar(valido({ extra: 1 })).mensajes).toHaveProperty('extra');
  });
});
