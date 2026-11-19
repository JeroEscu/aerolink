import { ErrorApi } from '../common/errores/error-api';
import { CancelacionReservaService } from './cancelacion-reserva.service';

/**
 * Orden y reglas de cancelar sin HTTP ni base de datos (ARQ-2). Una base falsa
 * responde por el texto de la consulta y deja la lista de lo que se ejecutó.
 */

interface Escenario {
  previas?: { codigo_vuelo: number }[];
  bloqueada?: {
    codigo_reserva: string;
    estado: string;
    fecha_vencimiento: Date;
    vencida: boolean;
  }[];
}

const HORA = 3_600_000;

function crear(e: Escenario) {
  const eventos: string[] = [];
  const query = jest.fn((sql: string): Promise<unknown> => {
    if (sql.includes('FOR UPDATE')) {
      eventos.push('bloquear reserva');
      return Promise.resolve(e.bloqueada ?? []);
    }
    if (sql.includes('SELECT codigo_vuelo FROM reserva')) {
      eventos.push('leer previa');
      return Promise.resolve(e.previas ?? []);
    }
    if (sql.includes(`estado = 'VENCIDA'`)) {
      eventos.push('guardar vencida');
    }
    if (sql.includes(`estado = 'CANCELADA'`)) {
      eventos.push('cancelar');
    }
    return Promise.resolve([]);
  });
  const manager = { query };
  const dataSource = {
    transaction: jest.fn((fn: (m: unknown) => Promise<unknown>) => fn(manager)),
  };
  const disponibilidad = {
    bloquearVuelo: jest.fn(() => {
      eventos.push('bloquear vuelo');
      return Promise.resolve({});
    }),
  };
  const misViajes = {
    detalle: jest.fn(() => {
      eventos.push('leer detalle');
      return Promise.resolve({ codigo: 'R000001', etiqueta: 'CANCELADA' });
    }),
  };
  const servicio = new CancelacionReservaService(
    dataSource as never,
    disponibilidad as never,
    misViajes as never,
  );
  return { servicio, eventos, disponibilidad, misViajes };
}

const error = async (p: Promise<unknown>) =>
  (await p.catch((x: unknown) => x)) as ErrorApi;

describe('CancelacionReservaService.cancelar', () => {
  it('bloquea el vuelo antes que la reserva y luego cancela', async () => {
    const { servicio, eventos, disponibilidad } = crear({
      previas: [{ codigo_vuelo: 1007 }],
      bloqueada: [
        {
          codigo_reserva: 'R000001',
          estado: 'RESERVADA',
          fecha_vencimiento: new Date(Date.now() + HORA),
          vencida: false,
        },
      ],
    });
    const r = await servicio.cancelar('c1', 'r1');
    expect(r).toMatchObject({ etiqueta: 'CANCELADA' });
    expect(disponibilidad.bloquearVuelo).toHaveBeenCalledWith(
      expect.anything(),
      1007,
    );
    expect(eventos).toEqual([
      'leer previa',
      'bloquear vuelo',
      'bloquear reserva',
      'cancelar',
      'leer detalle',
    ]);
  });

  it('responde 404 si la reserva no es del cliente o no es visible, sin bloquear nada', async () => {
    const { servicio, eventos } = crear({ previas: [] });
    const e = await error(servicio.cancelar('c1', 'r1'));
    expect(e.estadoHttp).toBe(404);
    expect(e.codigo).toBe('NO_ENCONTRADO');
    expect(eventos).toEqual(['leer previa']);
  });

  it('responde 404 si al bloquearla ya no es visible (por ejemplo, PAGADA)', async () => {
    const { servicio, eventos } = crear({
      previas: [{ codigo_vuelo: 1 }],
      bloqueada: [
        {
          codigo_reserva: 'R000001',
          estado: 'PAGADA',
          fecha_vencimiento: new Date(),
          vencida: false,
        },
      ],
    });
    const e = await error(servicio.cancelar('c1', 'r1'));
    expect(e.estadoHttp).toBe(404);
    expect(eventos).not.toContain('cancelar');
  });

  it('una RESERVADA con el plazo vencido se guarda VENCIDA y responde 409 RESERVA_VENCIDA con su plazo', async () => {
    const { servicio, eventos } = crear({
      previas: [{ codigo_vuelo: 1 }],
      bloqueada: [
        {
          codigo_reserva: 'R000042',
          estado: 'RESERVADA',
          // 23:00 UTC del 20 son las 18:00 del 20 en Colombia.
          fecha_vencimiento: new Date('2026-11-20T23:00:00.000Z'),
          vencida: true,
        },
      ],
    });
    const e = await error(servicio.cancelar('c1', 'r1'));
    expect(e.estadoHttp).toBe(409);
    expect(e.codigo).toBe('RESERVA_VENCIDA');
    expect(e.message).toBe(
      'La reserva R000042 ya venció. Superó su plazo de pago (20/11/2026 a las 18:00). Ya no se puede cancelar.',
    );
    expect(eventos).toContain('guardar vencida');
    expect(eventos).not.toContain('cancelar');
  });

  it('una reserva ya VENCIDA responde 409 RESERVA_VENCIDA sin escribir', async () => {
    const { servicio, eventos } = crear({
      previas: [{ codigo_vuelo: 1 }],
      bloqueada: [
        {
          codigo_reserva: 'R000042',
          estado: 'VENCIDA',
          fecha_vencimiento: new Date('2026-11-20T23:00:00.000Z'),
          vencida: true,
        },
      ],
    });
    const e = await error(servicio.cancelar('c1', 'r1'));
    expect(e.codigo).toBe('RESERVA_VENCIDA');
    expect(eventos).not.toContain('guardar vencida');
    expect(eventos).not.toContain('cancelar');
  });

  it('una reserva ya CANCELADA responde 409 RESERVA_NO_CANCELABLE sin escribir', async () => {
    const { servicio, eventos } = crear({
      previas: [{ codigo_vuelo: 1 }],
      bloqueada: [
        {
          codigo_reserva: 'R000042',
          estado: 'CANCELADA',
          fecha_vencimiento: new Date(Date.now() + HORA),
          vencida: false,
        },
      ],
    });
    const e = await error(servicio.cancelar('c1', 'r1'));
    expect(e.estadoHttp).toBe(409);
    expect(e.codigo).toBe('RESERVA_NO_CANCELABLE');
    expect(e.message).toBe('La reserva R000042 ya está cancelada.');
    expect(eventos).not.toContain('cancelar');
  });
});
