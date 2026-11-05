import { EntityManager } from 'typeorm';
import { ErrorApi } from '../../common/errores/error-api';
import { bloquearRuta, verificarChoque } from './choque';

const ORIGEN = { id: 'o', nombre: 'Pereira', zonaHoraria: 'America/Bogota' };
const DESTINO = { id: 'd', nombre: 'Bogotá', zonaHoraria: 'America/Bogota' };
const SALIDA = new Date('2026-06-10T15:00:00Z');

const manager = (filas: unknown[]) => {
  const query = jest.fn().mockResolvedValue(filas);
  return { query, m: { query } as unknown as EntityManager };
};

describe('choque', () => {
  it('bloquearRuta toma el bloqueo con la clave origen:destino', async () => {
    const { query, m } = manager([]);
    await bloquearRuta(m, 'o', 'd');
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('pg_advisory_xact_lock'),
      ['o:d'],
    );
  });

  it('sin vuelos cercanos no lanza y pasa excluirCodigo como parámetro', async () => {
    const { query, m } = manager([]);
    await verificarChoque(m, {
      origen: ORIGEN,
      destino: DESTINO,
      salida: SALIDA,
      excluirCodigo: 1011,
    });
    const [sql, parametros] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('codigo_vuelo <> $5');
    expect(parametros[4]).toBe(1011);
  });

  it('programar no excluye ninguno (null)', async () => {
    const { query, m } = manager([]);
    await verificarChoque(m, {
      origen: ORIGEN,
      destino: DESTINO,
      salida: SALIDA,
    });
    expect((query.mock.calls[0] as [string, unknown[]])[1][4]).toBeNull();
  });

  it('a menos de 30 minutos lanza 409 CONFLICTO con el vuelo y el error en hora', async () => {
    const { m } = manager([
      { codigo_vuelo: 1010, salida: new Date('2026-06-10T15:20:00Z') },
    ]);
    const error = (await verificarChoque(m, {
      origen: ORIGEN,
      destino: DESTINO,
      salida: SALIDA,
    }).catch((e: unknown) => e)) as ErrorApi;
    expect(error.estadoHttp).toBe(409);
    expect(error.codigo).toBe('CONFLICTO');
    expect(error.message).toContain('1010');
    expect(error.errores?.[0].campo).toBe('hora');
  });

  it('a exactamente 30 minutos no choca', async () => {
    const { m } = manager([
      { codigo_vuelo: 1010, salida: new Date('2026-06-10T15:30:00Z') },
    ]);
    await expect(
      verificarChoque(m, { origen: ORIGEN, destino: DESTINO, salida: SALIDA }),
    ).resolves.toBeUndefined();
  });
});
