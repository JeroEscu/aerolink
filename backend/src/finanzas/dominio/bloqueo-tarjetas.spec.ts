import { EntityManager } from 'typeorm';
import { bloquearTarjetas } from './bloqueo-tarjetas';

describe('bloquearTarjetas', () => {
  const crear = (filas: { id_tarjeta: string; saldo: string }[] = []) => {
    const query = jest.fn(() => Promise.resolve(filas));
    return { query, manager: { query } as unknown as EntityManager };
  };

  it('con una lista vacía no consulta', async () => {
    const { query, manager } = crear();
    expect((await bloquearTarjetas(manager, [])).size).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  it('bloquea en orden ascendente de id con FOR UPDATE, sin repetidos', async () => {
    const { query, manager } = crear([
      { id_tarjeta: 'a', saldo: '100' },
      { id_tarjeta: 'b', saldo: '200' },
    ]);
    const saldos = await bloquearTarjetas(manager, ['b', 'a', 'b']);
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, parametros] = query.mock.calls[0] as unknown as [
      string,
      unknown[],
    ];
    expect(sql).toMatch(/ORDER BY id_tarjeta FOR UPDATE/);
    expect(sql).toMatch(/trunc\(saldo\)::text/);
    expect(parametros).toEqual([['a', 'b']]);
    expect(saldos).toEqual(
      new Map([
        ['a', '100'],
        ['b', '200'],
      ]),
    );
  });

  it('una tarjeta inexistente no aparece en el resultado', async () => {
    const { manager } = crear([{ id_tarjeta: 'a', saldo: '0' }]);
    const saldos = await bloquearTarjetas(manager, ['a', 'z']);
    expect(saldos.has('z')).toBe(false);
  });
});
