import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ConfirmarFuerzaMayorDto } from './fuerza-mayor.dto';

const ID = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const MOTIVO = 'Cierre del aeropuerto por tormenta';

function validar(valores: Record<string, unknown>) {
  const dto = plainToInstance(ConfirmarFuerzaMayorDto, valores);
  const errores = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const mensajes: Record<string, string> = {};
  const recorrer = (lista: typeof errores, prefijo = '') => {
    for (const e of lista) {
      const campo = prefijo ? `${prefijo}.${e.property}` : e.property;
      if (e.constraints) {
        mensajes[campo] = Object.values(e.constraints)[0];
      }
      recorrer(e.children ?? [], campo);
    }
  };
  recorrer(errores);
  return { dto, mensajes };
}

const valido = (extra: Record<string, unknown> = {}) => ({
  version: 1,
  motivo: MOTIVO,
  resoluciones: [{ idTiquete: ID, tipo: 'REINTEGRAR' }],
  ...extra,
});

describe('ConfirmarFuerzaMayorDto', () => {
  it('acepta un lote válido con las tres soluciones y una lista vacía', () => {
    expect(
      validar(
        valido({
          resoluciones: [
            { idTiquete: ID, tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
            { idTiquete: ID2, tipo: 'REINTEGRAR' },
          ],
        }),
      ).mensajes,
    ).toEqual({});
    expect(validar(valido({ resoluciones: [] })).mensajes).toEqual({});
  });

  it('recorta los espacios del motivo antes de contar', () => {
    const { dto, mensajes } = validar(valido({ motivo: `   ${MOTIVO}  ` }));
    expect(mensajes).toEqual({});
    expect(dto.motivo).toBe(MOTIVO);
  });

  it.each([
    ['5 caracteres', 'corto'],
    ['5 con espacios alrededor', '   corto   '],
    ['9 caracteres', '123456789'],
    ['301 caracteres', 'x'.repeat(301)],
    ['vacío', ''],
    ['un número', 123],
  ])('el motivo %s es inválido, en español', (_n, motivo) => {
    expect(validar(valido({ motivo })).mensajes.motivo).toBe(
      'El motivo debe tener entre 10 y 300 caracteres.',
    );
  });

  it('el límite del motivo: 10 y 300 caracteres exactos son válidos', () => {
    expect(validar(valido({ motivo: '1234567890' })).mensajes).toEqual({});
    expect(validar(valido({ motivo: 'x'.repeat(300) })).mensajes).toEqual({});
  });

  it.each([0, -1, 1.5, '1', null, 2147483648])(
    'la versión %p es inválida',
    (version) => {
      expect(validar(valido({ version })).mensajes.version).toBe(
        'La versión del vuelo no es válida.',
      );
    },
  );

  it('acepta hasta 250 resoluciones y rechaza 251', () => {
    const lote = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        idTiquete: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        tipo: 'REINTEGRAR',
      }));
    expect(validar(valido({ resoluciones: lote(250) })).mensajes).toEqual({});
    expect(
      validar(valido({ resoluciones: lote(251) })).mensajes.resoluciones,
    ).toBe('Envía entre 0 y 250 resoluciones, una por tiquete.');
  });

  it('rechaza tiquetes repetidos y listas que no son listas', () => {
    expect(
      validar(
        valido({
          resoluciones: [
            { idTiquete: ID, tipo: 'REINTEGRAR' },
            { idTiquete: ID, tipo: 'REINTEGRAR' },
          ],
        }),
      ).mensajes.resoluciones,
    ).toBe('Envía entre 0 y 250 resoluciones, una por tiquete.');
    expect(
      validar(valido({ resoluciones: 'x' })).mensajes.resoluciones,
    ).toBeDefined();
    expect(
      validar({ version: 1, motivo: MOTIVO }).mensajes.resoluciones,
    ).toBeDefined();
  });

  it('el vuelo nuevo es obligatorio salvo en REINTEGRAR y está prohibido en REINTEGRAR', () => {
    expect(
      validar(
        valido({ resoluciones: [{ idTiquete: ID, tipo: 'REPROGRAMAR' }] }),
      ).mensajes['resoluciones.0.codigoVueloNuevo'],
    ).toBe('Elige el vuelo nuevo.');
    expect(
      validar(
        valido({
          resoluciones: [
            { idTiquete: ID, tipo: 'REUBICAR', codigoVueloNuevo: 0 },
          ],
        }),
      ).mensajes['resoluciones.0.codigoVueloNuevo'],
    ).toBe('Elige el vuelo nuevo.');
    expect(
      validar(
        valido({
          resoluciones: [
            { idTiquete: ID, tipo: 'REINTEGRAR', codigoVueloNuevo: 1020 },
          ],
        }),
      ).mensajes['resoluciones.0.codigoVueloNuevo'],
    ).toBe('Reintegrar no lleva vuelo nuevo.');
  });

  it('valida el tiquete y el tipo de cada resolución', () => {
    const { mensajes } = validar(
      valido({ resoluciones: [{ idTiquete: 'abc', tipo: 'BORRAR' }] }),
    );
    expect(mensajes['resoluciones.0.idTiquete']).toBe(
      'El tiquete no es válido.',
    );
    expect(mensajes['resoluciones.0.tipo']).toBe(
      'Elige una solución: reprogramar, reubicar o reintegrar.',
    );
  });

  it('rechaza campos no declarados, también dentro de una resolución', () => {
    expect(validar(valido({ otro: 1 })).mensajes.otro).toBeDefined();
    expect(
      validar(
        valido({
          resoluciones: [{ idTiquete: ID, tipo: 'REINTEGRAR', monto: 5 }],
        }),
      ).mensajes['resoluciones.0.monto'],
    ).toBeDefined();
  });
});
