import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ConfirmarSolucionDto } from './solucion.dto';

const ID = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';

function validar(valores: Record<string, unknown>) {
  const dto = plainToInstance(ConfirmarSolucionDto, valores);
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
  soluciones: [{ idTiquete: ID, tipo: 'REINTEGRAR' }],
  ...extra,
});

const lista = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    idTiquete: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    tipo: 'REINTEGRAR',
  }));

describe('ConfirmarSolucionDto (E6, V10)', () => {
  it('acepta las tres soluciones de una reserva', () => {
    expect(
      validar(
        valido({
          soluciones: [
            { idTiquete: ID, tipo: 'REPROGRAMAR', codigoVueloNuevo: 1020 },
            { idTiquete: ID2, tipo: 'REINTEGRAR' },
            {
              idTiquete: '33333333-3333-4333-8333-333333333333',
              tipo: 'REUBICAR',
              codigoVueloNuevo: 1021,
            },
          ],
        }),
      ).mensajes,
    ).toEqual({});
  });

  it('acepta de 1 a 5 soluciones y rechaza 0 o 6 (antes de «250 resoluciones»)', () => {
    expect(validar(valido({ soluciones: lista(1) })).mensajes).toEqual({});
    expect(validar(valido({ soluciones: lista(5) })).mensajes).toEqual({});
    const mensaje = 'Envía entre 1 y 5 soluciones, una por tiquete.';
    expect(validar(valido({ soluciones: lista(6) })).mensajes.soluciones).toBe(
      mensaje,
    );
    expect(validar(valido({ soluciones: [] })).mensajes.soluciones).toBe(
      mensaje,
    );
    expect(
      validar(valido({ soluciones: lista(251) })).mensajes.soluciones,
    ).toBe(mensaje);
  });

  it('rechaza tiquetes repetidos, listas que no son listas y la lista ausente', () => {
    const mensaje = 'Envía entre 1 y 5 soluciones, una por tiquete.';
    expect(
      validar(
        valido({
          soluciones: [
            { idTiquete: ID, tipo: 'REINTEGRAR' },
            { idTiquete: ID, tipo: 'REINTEGRAR' },
          ],
        }),
      ).mensajes.soluciones,
    ).toBe(mensaje);
    expect(
      validar(valido({ soluciones: 'x' })).mensajes.soluciones,
    ).toBeDefined();
    expect(validar({}).mensajes.soluciones).toBeDefined();
  });

  it('el vuelo nuevo es obligatorio salvo al reembolsar y está prohibido al reembolsar', () => {
    expect(
      validar(valido({ soluciones: [{ idTiquete: ID, tipo: 'REPROGRAMAR' }] }))
        .mensajes['soluciones.0.codigoVueloNuevo'],
    ).toBe('Elige el vuelo nuevo.');
    expect(
      validar(
        valido({
          soluciones: [
            { idTiquete: ID, tipo: 'REUBICAR', codigoVueloNuevo: 0 },
          ],
        }),
      ).mensajes['soluciones.0.codigoVueloNuevo'],
    ).toBe('Elige el vuelo nuevo.');
    expect(
      validar(
        valido({
          soluciones: [
            { idTiquete: ID, tipo: 'REINTEGRAR', codigoVueloNuevo: 1020 },
          ],
        }),
      ).mensajes['soluciones.0.codigoVueloNuevo'],
    ).toBe('Reembolsar no lleva vuelo nuevo.');
  });

  it('valida el tiquete y el tipo de cada solución, en español', () => {
    const { mensajes } = validar(
      valido({ soluciones: [{ idTiquete: 'abc', tipo: 'BORRAR' }] }),
    );
    expect(mensajes['soluciones.0.idTiquete']).toBe('El tiquete no es válido.');
    expect(mensajes['soluciones.0.tipo']).toBe(
      'Elige una solución: reprogramar, reubicar o reembolsar.',
    );
  });

  it('rechaza campos no declarados, también dentro de una solución', () => {
    expect(validar(valido({ otro: 1 })).mensajes.otro).toBeDefined();
    expect(
      validar(
        valido({
          soluciones: [{ idTiquete: ID, tipo: 'REINTEGRAR', monto: 5 }],
        }),
      ).mensajes['soluciones.0.monto'],
    ).toBeDefined();
  });
});
