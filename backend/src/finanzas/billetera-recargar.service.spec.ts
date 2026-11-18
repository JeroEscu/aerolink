import { DataSource, EntityManager } from 'typeorm';
import { hoyEnColombia } from '../common/validaciones/fecha-nacimiento';
import { BilleteraService } from './billetera.service';

const ADULTO = '1990-05-20';
const MENOR = `${Number(hoyEnColombia().slice(0, 4)) - 10}-01-01`;
const FILA = {
  id_tarjeta: 'a',
  tipo: 'CREDITO',
  ultimos4: '1234',
  titular: 'Ana Pérez',
  vencimiento: '2035-12',
  vencida: false,
  saldo: 'x',
};

function montar(opciones: {
  nacimiento?: string;
  propia?: boolean;
  saldo?: string;
  vencida?: boolean;
}) {
  const sentencias: string[] = [];
  const query = jest.fn((sql: string) => {
    const t = sql.replace(/\s+/g, ' ').trim();
    sentencias.push(t);
    if (t.includes('FROM usuario')) {
      return Promise.resolve([
        { fecha_nacimiento: opciones.nacimiento ?? ADULTO },
      ]);
    }
    if (t.includes('AND id_cliente = $2')) {
      return Promise.resolve(opciones.propia === false ? [] : [{}]);
    }
    if (t.includes('FOR UPDATE')) {
      return Promise.resolve([
        { id_tarjeta: 'a', saldo: opciones.saldo ?? '1000' },
      ]);
    }
    if (t.includes('ultimos4')) {
      return Promise.resolve([{ ...FILA }]);
    }
    if (t.includes('AS vencida')) {
      return Promise.resolve([{ vencida: opciones.vencida ?? false }]);
    }
    if (t.startsWith('INSERT INTO movimiento_financiero')) {
      return Promise.resolve([{ id_movimiento: 'm1', fecha: new Date(0) }]);
    }
    return Promise.resolve([]);
  });
  const manager = { query } as unknown as EntityManager;
  const transaction = jest.fn((cb: (m: EntityManager) => Promise<unknown>) =>
    cb(manager),
  );
  const servicio = new BilleteraService({
    query,
    transaction,
  } as unknown as DataSource);
  return { servicio, sentencias, transaction };
}

describe('BilleteraService.recargar', () => {
  it('orden: edad, propiedad, bloqueo, vigencia, INSERT del movimiento y UPDATE del saldo', async () => {
    const { servicio, sentencias } = montar({});
    const r = await servicio.recargar('c1', 'a', 100000);
    expect(sentencias[0]).toContain('FROM usuario');
    expect(sentencias[1]).toContain('AND id_cliente = $2');
    expect(sentencias[1]).not.toContain('FOR UPDATE');
    expect(sentencias[2]).toContain('ORDER BY id_tarjeta FOR UPDATE');
    expect(sentencias[3]).toContain('AS vencida');
    expect(sentencias[4]).toMatch(/^INSERT INTO movimiento_financiero/);
    expect(sentencias[5]).toMatch(/^UPDATE tarjeta_simulada SET saldo/);
    expect(sentencias[6]).toContain('ultimos4');
    expect(r.movimiento).toMatchObject({
      tipo: 'RECARGA',
      monto: '100000',
      saldoPosterior: '101000',
      reserva: null,
      fecha: '1970-01-01T00:00:00.000Z',
    });
  });

  it('el menor recibe 403 sin abrir transacción', async () => {
    const { servicio, transaction } = montar({ nacimiento: MENOR });
    await expect(servicio.recargar('c1', 'a', 100000)).rejects.toMatchObject({
      estadoHttp: 403,
      codigo: 'MENOR_DE_EDAD',
    });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('tarjeta ajena: 404 sin bloquear', async () => {
    const { servicio, sentencias } = montar({ propia: false });
    await expect(servicio.recargar('c1', 'a', 100000)).rejects.toMatchObject({
      estadoHttp: 404,
    });
    expect(sentencias.some((s) => s.includes('FOR UPDATE'))).toBe(false);
  });

  it('vencida: 409 y no escribe', async () => {
    const { servicio, sentencias } = montar({ vencida: true });
    await expect(servicio.recargar('c1', 'a', 100000)).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: 'TARJETA_VENCIDA',
      message: 'No se puede recargar una tarjeta vencida.',
    });
    expect(sentencias.some((s) => /^(INSERT|UPDATE)/.test(s))).toBe(false);
  });

  it('pasa del tope: 409 con lo que se puede sumar; quedar justo en el tope se acepta', async () => {
    const { servicio } = montar({ saldo: '999950000' });
    await expect(servicio.recargar('c1', 'a', 100000)).rejects.toMatchObject({
      codigo: 'SALDO_MAXIMO',
      message:
        'La recarga supera el saldo máximo. Una tarjeta no puede tener más de $ 999.999.999. A esta tarjeta puedes sumarle hasta $ 49.999.',
    });
    const justo = montar({ saldo: '999989999' });
    await expect(
      justo.servicio.recargar('c1', 'a', 10000),
    ).resolves.toBeDefined();
  });
});
