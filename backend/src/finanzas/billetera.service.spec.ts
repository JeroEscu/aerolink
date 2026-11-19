import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { TipoTarjeta } from '../common/enums/tipo-tarjeta.enum';
import { ErrorApi } from '../common/errores/error-api';
import { hoyEnColombia } from '../common/validaciones/fecha-nacimiento';
import {
  BilleteraService,
  MENSAJE_LIMITE_TARJETAS,
  MENSAJE_MENOR_DE_EDAD,
  MENSAJE_TARJETA_REPETIDA,
  MENSAJE_VENCIMIENTO_PASADO,
} from './billetera.service';
import { RegistrarTarjetaDto } from './dto/registrar-tarjeta.dto';

const ADULTO = '1990-05-20';
const MENOR = `${Number(hoyEnColombia().slice(0, 4)) - 10}-01-01`;
const ANIO = Number(hoyEnColombia().slice(0, 4));

const dto = (
  extra: Partial<RegistrarTarjetaDto> = {},
): RegistrarTarjetaDto => ({
  tipo: TipoTarjeta.CREDITO,
  numero: '4000000000001234',
  mesVencimiento: 12,
  anioVencimiento: ANIO + 1,
  titular: 'Ana Pérez',
  ...extra,
});

const FILA = {
  id_tarjeta: 'id-1',
  tipo: 'CREDITO',
  ultimos4: '1234',
  titular: 'Ana Pérez',
  vencimiento: `${ANIO + 1}-12`,
  vencida: false,
  saldo: '0',
};

/**
 * Prepara un DataSource falso. `respuestas` decide la respuesta de cada
 * sentencia según su texto; `sentencias` guarda el orden en que se ejecutaron.
 */
function crear(opciones: {
  nacimiento?: string;
  repetida?: boolean;
  vigentes?: number;
  fallaInsert?: Error;
}) {
  const sentencias: string[] = [];
  const query = jest.fn((sql: string) => {
    const texto = sql.replace(/\s+/g, ' ').trim();
    sentencias.push(texto);
    if (texto.includes('FROM usuario')) {
      return Promise.resolve([
        { fecha_nacimiento: opciones.nacimiento ?? ADULTO },
      ]);
    }
    if (texto.includes('FOR NO KEY UPDATE')) {
      return Promise.resolve([{ '?column?': 1 }]);
    }
    if (texto.includes('AND numero =')) {
      return Promise.resolve(opciones.repetida ? [{}] : []);
    }
    if (texto.includes('count(*)')) {
      return Promise.resolve([{ total: String(opciones.vigentes ?? 0) }]);
    }
    if (texto.startsWith('INSERT INTO tarjeta_simulada')) {
      if (opciones.fallaInsert) {
        return Promise.reject(opciones.fallaInsert);
      }
      return Promise.resolve([{ ...FILA }]);
    }
    return Promise.resolve([]);
  });
  const manager = { query } as unknown as EntityManager;
  const transaction = jest.fn((cb: (m: EntityManager) => Promise<unknown>) => {
    sentencias.push('BEGIN');
    return cb(manager);
  });
  const dataSource = { query, transaction } as unknown as DataSource;
  return {
    servicio: new BilleteraService(dataSource),
    sentencias,
    transaction,
  };
}

describe('BilleteraService.registrar', () => {
  it('orden: edad, bloqueo de cliente, repetida, tope, INSERT, movimiento y saldo', async () => {
    const { servicio, sentencias } = crear({});
    await servicio.registrar('c1', dto({ saldoInicial: 200000 }));
    const inicios = sentencias.map((s) => s.slice(0, 30));
    expect(inicios[0]).toContain('SELECT fecha_nacimiento');
    expect(inicios[1]).toBe('BEGIN');
    expect(sentencias[2]).toMatch(/FROM cliente .* FOR NO KEY UPDATE/);
    expect(sentencias[3]).toContain('AND numero =');
    expect(sentencias[4]).toContain('count(*)');
    expect(sentencias[5]).toMatch(/^INSERT INTO tarjeta_simulada/);
    expect(sentencias[6]).toMatch(/^INSERT INTO movimiento_financiero/);
    expect(sentencias[7]).toMatch(/^UPDATE tarjeta_simulada SET saldo/);
  });

  it('sin saldo inicial no crea movimiento', async () => {
    const { servicio, sentencias } = crear({});
    const tarjeta = await servicio.registrar('c1', dto());
    expect(sentencias.some((s) => s.includes('movimiento_financiero'))).toBe(
      false,
    );
    expect(tarjeta).toEqual({
      id: 'id-1',
      tipo: 'CREDITO',
      ultimos4: '1234',
      titular: 'Ana Pérez',
      vencimiento: `${ANIO + 1}-12`,
      vencida: false,
      saldo: '0',
    });
    expect(JSON.stringify(tarjeta)).not.toContain('4000000000001234');
  });

  it('el saldo de la respuesta es el saldo inicial', async () => {
    const { servicio } = crear({});
    expect(
      (await servicio.registrar('c1', dto({ saldoInicial: 10000 }))).saldo,
    ).toBe('10000');
  });

  it('el menor recibe 403 y no abre transacción', async () => {
    const { servicio, transaction, sentencias } = crear({ nacimiento: MENOR });
    await expect(servicio.registrar('c1', dto())).rejects.toMatchObject({
      estadoHttp: 403,
      codigo: 'MENOR_DE_EDAD',
      message: MENSAJE_MENOR_DE_EDAD,
    });
    expect(transaction).not.toHaveBeenCalled();
    expect(sentencias).toHaveLength(1);
  });

  it('un vencimiento pasado da 400 en el campo vencimiento, sin transacción', async () => {
    const { servicio, transaction } = crear({});
    const error = (await servicio
      .registrar('c1', dto({ anioVencimiento: ANIO - 1 }))
      .catch((e: unknown) => e)) as ErrorApi;
    expect(error.estadoHttp).toBe(400);
    expect(error.errores).toEqual([
      { campo: 'vencimiento', mensaje: MENSAJE_VENCIMIENTO_PASADO },
    ]);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('un año pasado del tope da 400 con el año máximo', async () => {
    const { servicio } = crear({});
    const error = (await servicio
      .registrar('c1', dto({ anioVencimiento: ANIO + 21, mesVencimiento: 1 }))
      .catch((e: unknown) => e)) as ErrorApi;
    expect(error.errores?.[0].mensaje).toBe(`Elige un año hasta ${ANIO + 20}.`);
  });

  it('número repetido: 409 y no inserta', async () => {
    const { servicio, sentencias } = crear({ repetida: true });
    await expect(servicio.registrar('c1', dto())).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: 'TARJETA_REPETIDA',
      message: MENSAJE_TARJETA_REPETIDA,
    });
    expect(sentencias.some((s) => s.startsWith('INSERT'))).toBe(false);
  });

  it('con 5 vigentes: 409 LIMITE_TARJETAS y no inserta', async () => {
    const { servicio, sentencias } = crear({ vigentes: 5 });
    await expect(servicio.registrar('c1', dto())).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: 'LIMITE_TARJETAS',
      message: MENSAJE_LIMITE_TARJETAS,
    });
    expect(sentencias.some((s) => s.startsWith('INSERT'))).toBe(false);
  });

  it('con 4 vigentes registra', async () => {
    const { servicio } = crear({ vigentes: 4 });
    await expect(servicio.registrar('c1', dto())).resolves.toBeDefined();
  });

  it('el 23505 de uq_tarjeta_cliente_numero se traduce al 409 de repetida', async () => {
    const falla = new QueryFailedError('INSERT', [], {
      code: '23505',
      constraint: 'uq_tarjeta_cliente_numero',
    } as unknown as Error);
    const { servicio } = crear({ fallaInsert: falla });
    await expect(servicio.registrar('c1', dto())).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: 'TARJETA_REPETIDA',
    });
  });

  it('otro error de la base se propaga', async () => {
    const { servicio } = crear({ fallaInsert: new Error('caída') });
    await expect(servicio.registrar('c1', dto())).rejects.toThrow('caída');
  });
});

describe('BilleteraService.consultar', () => {
  it('devuelve menorDeEdad y las tarjetas en el orden de la consulta', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ fecha_nacimiento: MENOR }])
      .mockResolvedValueOnce([{ ...FILA }]);
    const servicio = new BilleteraService({ query } as unknown as DataSource);
    const r = await servicio.consultar('c1');
    expect(r.menorDeEdad).toBe(true);
    expect(r.tarjetas).toHaveLength(1);
    const sql = (query.mock.calls[1] as [string])[0];
    expect(sql).toMatch(
      /ORDER BY \(fecha_vencimiento < \$2::date\) ASC, fecha_vencimiento ASC, id_tarjeta ASC/,
    );
    expect(sql).not.toMatch(/\bnumero\b(?!, 4)/);
  });
});
