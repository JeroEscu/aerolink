import { DataSource } from 'typeorm';
import { BilleteraService } from './billetera.service';

function montar(propia = true) {
  const llamadas: { sql: string; parametros: unknown[] }[] = [];
  const query = jest.fn((sql: string, parametros: unknown[] = []) => {
    const sqlLimpio = sql.replace(/\s+/g, ' ').trim();
    llamadas.push({ sql: sqlLimpio, parametros });
    if (sqlLimpio.includes('AND id_cliente = $2')) {
      return Promise.resolve(propia ? [{}] : []);
    }
    if (sqlLimpio.includes('count(*)')) {
      return Promise.resolve([{ total: '23' }]);
    }
    return Promise.resolve([
      {
        id_movimiento: 'm1',
        tipo: 'PAGO',
        monto: '300000',
        fecha: new Date(0),
        saldo_posterior: '700000',
        id_reserva: 'res-1',
        codigo_reserva: 'R000123',
        origen: 'Pereira',
        destino: 'Bogotá',
      },
      {
        id_movimiento: 'm2',
        tipo: 'RECARGA',
        monto: '1000000',
        fecha: new Date(0),
        saldo_posterior: '1000000',
        id_reserva: null,
        codigo_reserva: null,
        origen: null,
        destino: null,
      },
    ]);
  });
  return {
    servicio: new BilleteraService({ query } as unknown as DataSource),
    llamadas,
  };
}

describe('BilleteraService.movimientos', () => {
  it('sin filtro: 10 por página, orden fecha DESC y numero DESC, sin tipo en la consulta', async () => {
    const { servicio, llamadas } = montar();
    const r = await servicio.movimientos('c1', 't1', {});
    expect(r).toMatchObject({ total: 23, pagina: 1, tamano: 10 });
    const lista = llamadas[2];
    expect(lista.sql).toContain('ORDER BY m.fecha DESC, m.numero DESC');
    expect(lista.sql).toContain('LIMIT 10 OFFSET $2');
    expect(lista.sql).not.toContain('m.tipo =');
    expect(lista.parametros).toEqual(['t1', 0]);
  });

  it('con tipo y página 3: filtro parametrizado y desplazamiento de 20', async () => {
    const { servicio, llamadas } = montar();
    await servicio.movimientos('c1', 't1', {
      tipo: 'PAGO' as never,
      pagina: 3,
    });
    expect(llamadas[1].sql).toContain('m.tipo = $2');
    expect(llamadas[2].parametros).toEqual(['t1', 'PAGO', 20]);
  });

  it('arma la reserva con código y ruta, o null en la RECARGA', async () => {
    const { servicio } = montar();
    const r = await servicio.movimientos('c1', 't1', {});
    expect(r.elementos[0].reserva).toEqual({
      id: 'res-1',
      codigo: 'R000123',
      origen: 'Pereira',
      destino: 'Bogotá',
    });
    expect(r.elementos[1].reserva).toBeNull();
    expect(r.elementos[0].saldoPosterior).toBe('700000');
  });

  it('una tarjeta ajena da 404 y no consulta movimientos', async () => {
    const { servicio, llamadas } = montar(false);
    await expect(servicio.movimientos('c1', 't1', {})).rejects.toMatchObject({
      estadoHttp: 404,
    });
    expect(llamadas).toHaveLength(1);
  });
});
