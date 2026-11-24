import { EntityManager } from 'typeorm';
import { TipoTarjeta } from '../common/enums/tipo-tarjeta.enum';
import { ErrorApi } from '../common/errores/error-api';
import {
  MENSAJE_SIN_TARJETA,
  ReservaAReembolsar,
  aplicarReembolsos,
  bloquearReservas,
  cargarTiquetesReserva,
} from './reembolso-fuerza-mayor';

const T1 = '00000000-0000-4000-8000-0000000000d1';
const T2 = '00000000-0000-4000-8000-0000000000d2';

const tarjeta = (idTarjeta: string) => ({
  idTarjeta,
  tipo: TipoTarjeta.DEBITO,
  ultimos4: '4417',
});
const tiquete = (
  idTiquete: string,
  precioPagado: string,
  id: string | null,
) => ({
  idTiquete,
  precioPagado,
  tarjeta: id ? tarjeta(id) : null,
});

function gestor(saldos: Record<string, string> = { [T1]: '1000', [T2]: '0' }) {
  const sentencias: { sql: string; parametros: unknown[] }[] = [];
  const query = jest.fn((sql: string, parametros: unknown[] = []) => {
    sentencias.push({ sql, parametros });
    if (sql.includes('FROM tarjeta_simulada') && sql.includes('FOR UPDATE')) {
      const ids = parametros[0] as string[];
      return Promise.resolve(
        ids
          .filter((id) => saldos[id] !== undefined)
          .sort()
          .map((id) => ({ id_tarjeta: id, saldo: saldos[id] })),
      );
    }
    return Promise.resolve([]);
  });
  return {
    manager: { query } as unknown as EntityManager,
    sentencias,
    posicion: (texto: string) =>
      sentencias.findIndex((s) => s.sql.includes(texto)),
  };
}

describe('aplicarReembolsos (E6, E7, X16, W6)', () => {
  it('bloquea las tarjetas antes de cualquier INSERT y encadena los saldos de cada tarjeta', async () => {
    const { manager, sentencias, posicion } = gestor();
    const reservas: ReservaAReembolsar[] = [
      {
        idReserva: 'R1',
        tiquetes: [tiquete('t1', '100000', T1), tiquete('t2', '50000', T1)],
      },
      { idReserva: 'R2', tiquetes: [tiquete('t3', '30000', T2)] },
    ];
    const r = await aplicarReembolsos(manager, reservas, { automatica: true });

    expect(r).toEqual({ reservas: 2, tiquetes: 3, total: '180000' });
    const bloqueo = posicion('FOR UPDATE');
    expect(bloqueo).toBe(0);
    expect(sentencias[bloqueo].parametros[0]).toEqual([T1, T2]);
    expect(posicion('INSERT INTO resolucion_afectacion')).toBeGreaterThan(
      bloqueo,
    );
    expect(posicion('INSERT INTO movimiento_financiero')).toBeGreaterThan(
      posicion('INSERT INTO resolucion_afectacion'),
    );

    const movimientos = sentencias
      .filter((s) => s.sql.includes('INSERT INTO movimiento_financiero'))
      .map((s) => s.parametros);
    expect(movimientos).toEqual([
      [T1, 'R1', '100000', '101000'],
      [T1, 'R1', '50000', '151000'],
      [T2, 'R2', '30000', '30000'],
    ]);
    const saldos = sentencias
      .filter((s) => s.sql.includes('UPDATE tarjeta_simulada'))
      .map((s) => s.parametros);
    expect(saldos).toEqual([
      [T1, '151000'],
      [T2, '30000'],
    ]);
  });

  it('una resolución REINTEGRAR por tiquete con el monto exacto y la bandera automatica', async () => {
    for (const automatica of [true, false]) {
      const { manager, sentencias } = gestor();
      await aplicarReembolsos(
        manager,
        [
          {
            idReserva: 'R1',
            tiquetes: [tiquete('t1', '157250', T1), tiquete('t2', '2', T1)],
          },
        ],
        { automatica },
      );
      const insert = sentencias.find((s) =>
        s.sql.includes('INSERT INTO resolucion_afectacion'),
      )!;
      expect(insert.parametros).toEqual([
        'REINTEGRAR',
        automatica,
        ['t1', 't2'],
        ['157250', '2'],
      ]);
    }
  });

  it('sin tiquetes no toca la base', async () => {
    const { manager, sentencias } = gestor();
    expect(await aplicarReembolsos(manager, [], { automatica: true })).toEqual({
      reservas: 0,
      tiquetes: 0,
      total: '0',
    });
    expect(sentencias).toHaveLength(0);
  });

  it('un tiquete sin tarjeta: 409 CONFLICTO antes de bloquear ni escribir', async () => {
    const { manager, sentencias } = gestor();
    const promesa = aplicarReembolsos(
      manager,
      [{ idReserva: 'R1', tiquetes: [tiquete('t1', '1000', null)] }],
      { automatica: false },
    );
    await expect(promesa).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: 'CONFLICTO',
      message: MENSAJE_SIN_TARJETA,
    });
    expect(sentencias).toHaveLength(0);
  });

  it('una tarjeta que ya no existe al bloquear: 409 CONFLICTO sin escribir', async () => {
    const { manager, sentencias } = gestor({});
    const error = await aplicarReembolsos(
      manager,
      [{ idReserva: 'R1', tiquetes: [tiquete('t1', '1000', T1)] }],
      { automatica: true },
    ).catch((e: unknown) => e as ErrorApi);
    expect(error).toBeInstanceOf(ErrorApi);
    expect(sentencias.every((s) => !s.sql.startsWith('INSERT'))).toBe(true);
    expect(sentencias.every((s) => !s.sql.startsWith('UPDATE'))).toBe(true);
  });
});

describe('bloquearReservas (X16)', () => {
  it('bloquea con FOR UPDATE en orden de id, sin repetidos', async () => {
    const query = jest.fn(() =>
      Promise.resolve([{ id_reserva: 'a' }, { id_reserva: 'b' }]),
    );
    const ids = await bloquearReservas({ query } as unknown as EntityManager, [
      'b',
      'a',
      'b',
    ]);
    expect(ids).toEqual(['a', 'b']);
    const [sql, parametros] = query.mock.calls[0] as unknown as [
      string,
      unknown[],
    ];
    expect(sql).toContain('ORDER BY id_reserva FOR UPDATE');
    expect(parametros).toEqual([['a', 'b']]);
  });

  it('sin ids no consulta', async () => {
    const query = jest.fn();
    expect(
      await bloquearReservas({ query } as unknown as EntityManager, []),
    ).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });
});

describe('cargarTiquetesReserva', () => {
  const fila = (id: string, nacimiento: string) => ({
    id_reserva: 'R1',
    codigo_reserva: 'R000500',
    id_cliente: 'C1',
    comprador_nombres: 'Camila',
    comprador_apellidos: 'Ríos',
    id_tiquete: id,
    clase: 'ECONOMICA',
    precio_pagado: '100000',
    porcentaje_descuento: 10,
    id_viajero: `v-${id}`,
    clave_documento: `k-${id}`,
    nombres: 'Ana',
    apellidos: 'Pérez',
    fecha_nacimiento: nacimiento,
  });
  const AHORA = new Date('2026-06-01T17:00:00Z');

  it('arma la reserva con la tarjeta de la cadena y marca al menor (fecha de Colombia)', async () => {
    const query = jest.fn((sql: string) => {
      if (sql.includes('WITH RECURSIVE')) {
        return Promise.resolve([
          {
            id_tiquete: 't1',
            id_tarjeta: T1,
            tipo: 'DEBITO',
            ultimos4: '4417',
          },
        ]);
      }
      return Promise.resolve([
        fila('t1', '1990-01-01'),
        fila('t2', '2015-03-04'),
      ]);
    });
    const [reserva] = await cargarTiquetesReserva(
      { query } as unknown as EntityManager,
      { codigoVuelo: 1020 },
      AHORA,
    );
    expect(reserva.incluyeMenor).toBe(true);
    expect(reserva.comprador).toBe('Camila Ríos');
    expect(reserva.tiquetes[0].tarjeta).toEqual({
      idTarjeta: T1,
      tipo: 'DEBITO',
      ultimos4: '4417',
    });
    expect(reserva.tiquetes[1].tarjeta).toBeNull();
    expect(reserva.tiquetes.map((t) => t.viajero.menor)).toEqual([false, true]);
    expect(reserva.tiquetes[0].porcentajeDescuento).toBe(10);
  });

  it('filtra por vuelo o por reserva, siempre PAGADA y sin resolución', async () => {
    const query = jest.fn(() => Promise.resolve([]));
    const m = { query } as unknown as EntityManager;
    await cargarTiquetesReserva(m, { codigoVuelo: 1020 }, AHORA);
    await cargarTiquetesReserva(m, { idReserva: 'abc' }, AHORA);
    const [a, b] = query.mock.calls as unknown as [string, unknown[]][];
    expect(a[0]).toContain('r.codigo_vuelo = $1');
    expect(a[1]).toEqual([1020]);
    expect(b[0]).toContain('r.id_reserva = $1');
    expect(b[1]).toEqual(['abc']);
    for (const [sql] of [a, b]) {
      expect(sql).toContain("r.estado = 'PAGADA'");
      expect(sql).toContain('NOT EXISTS');
    }
  });
});
