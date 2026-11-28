import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { ErrorApi } from '../common/errores/error-api';
import { CancelacionCompraService } from './cancelacion-compra.service';

/**
 * Orden y reglas de cancelar una compra sin HTTP ni base de datos (ARQ-2). Una
 * base falsa responde por el texto de la consulta y deja lo que se ejecutó.
 */

const HORA = 3_600_000;

interface Escenario {
  previas?: { codigo_vuelo: number }[];
  reserva?: { codigo_reserva: string; estado: string }[];
  vuelo?: { estado: EstadoVuelo; salida: Date };
  /** Filas de `tarjetaDeCompra`; por defecto, la tarjeta ••••4417. */
  tarjeta?: { id_tarjeta: string; tipo: string; ultimos4: string }[];
  tarjetaBloqueada?: { id_tarjeta: string; saldo: string }[];
  correoComprador?: string;
  /** Un viajero por correo; sus tiquetes son `t1`, `t2`… en este orden. */
  correosViajeros?: string[];
  /** `id_tiquete` cuyo check-in anula la cancelación. */
  anulados?: string[];
}

function crear(e: Escenario) {
  const eventos: string[] = [];
  const consultas: { sql: string; parametros?: unknown[] }[] = [];
  const query = jest.fn((sql: string, parametros?: unknown[]) => {
    consultas.push({ sql, parametros });
    if (sql.includes('FOR UPDATE OF s')) {
      eventos.push('bloquear sillas');
      return Promise.resolve([]);
    }
    if (sql.startsWith('UPDATE checkin')) {
      eventos.push('anular check-in');
      return Promise.resolve([
        (e.anulados ?? []).map((id_tiquete) => ({ id_tiquete })),
        (e.anulados ?? []).length,
      ]);
    }
    if (sql.includes('SELECT codigo_vuelo FROM reserva')) {
      eventos.push('leer previa');
      return Promise.resolve(e.previas ?? [{ codigo_vuelo: 1015 }]);
    }
    if (sql.includes('SELECT now() AS ahora')) {
      return Promise.resolve([{ ahora: new Date() }]);
    }
    if (sql.includes('SELECT codigo_reserva, estado FROM reserva')) {
      eventos.push('bloquear reserva');
      return Promise.resolve(
        e.reserva ?? [{ codigo_reserva: 'R000123', estado: 'PAGADA' }],
      );
    }
    if (sql.includes('FROM tiquete WHERE id_reserva')) {
      return Promise.resolve([
        { id_tiquete: 't1', precio: '189000' },
        { id_tiquete: 't2', precio: '211000' },
      ]);
    }
    if (sql.includes('JOIN tarjeta_simulada ts')) {
      return Promise.resolve(
        e.tarjeta ?? [{ id_tarjeta: 'k1', tipo: 'DEBITO', ultimos4: '4417' }],
      );
    }
    if (sql.includes('FROM tarjeta_simulada') && sql.includes('FOR UPDATE')) {
      eventos.push('bloquear tarjeta');
      return Promise.resolve(
        e.tarjetaBloqueada ?? [{ id_tarjeta: 'k1', saldo: '1000000' }],
      );
    }
    if (sql.includes(`'REINTEGRO'`)) {
      eventos.push('insertar reintegro');
    }
    if (sql.includes('UPDATE tarjeta_simulada')) {
      eventos.push('subir saldo');
    }
    if (sql.includes(`estado = 'CANCELADA'`)) {
      eventos.push('cancelar');
    }
    if (sql.includes('FROM tiquete t JOIN viajero')) {
      return Promise.resolve(
        (e.correosViajeros ?? ['luis@correo.co']).map((correo, i) => ({
          id_tiquete: `t${i + 1}`,
          correo,
        })),
      );
    }
    if (sql.includes('FROM usuario')) {
      return Promise.resolve([
        { correo: e.correoComprador ?? 'ana@correo.co' },
      ]);
    }
    if (sql.includes('FROM vuelo v')) {
      return Promise.resolve([
        { nombre: 'Cali', zona_horaria: 'America/Bogota' },
      ]);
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
      return Promise.resolve({
        codigoVuelo: 1015,
        estado: e.vuelo?.estado ?? EstadoVuelo.PROGRAMADO,
        salida: e.vuelo?.salida ?? new Date(Date.now() + 72 * HORA),
      });
    }),
  };
  const misViajes = {
    detalle: jest.fn(() => {
      eventos.push('leer detalle');
      return Promise.resolve({
        codigo: 'R000123',
        etiqueta: 'CANCELADA',
        vuelo: {
          codigo: 1015,
          origen: 'Cali',
          destino: 'Cartagena',
          salida: {},
        },
        viajeros: [{ nombres: 'Ana', apellidos: 'Pérez' }],
      });
    }),
  };
  const correo = { enviar: jest.fn() };
  const servicio = new CancelacionCompraService(
    dataSource as never,
    disponibilidad as never,
    misViajes as never,
    correo as never,
  );
  return { servicio, eventos, consultas, correo, disponibilidad };
}

const error = async (p: Promise<unknown>) =>
  (await p.catch((x: unknown) => x)) as ErrorApi;

describe('CancelacionCompraService.cancelar', () => {
  it('bloquea vuelo, luego la reserva, las sillas y la tarjeta, y recién entonces escribe (X16, BD-6)', async () => {
    const { servicio, eventos } = crear({});
    const r = await servicio.cancelar('c1', 'r1');
    expect(eventos).toEqual([
      'leer previa',
      'bloquear vuelo',
      'bloquear reserva',
      'bloquear sillas',
      'anular check-in',
      'bloquear tarjeta',
      'insertar reintegro',
      'subir saldo',
      'cancelar',
      'leer detalle',
    ]);
    expect(r.reintegro).toEqual({
      monto: '400000',
      tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
    });
  });

  it('el REINTEGRO lleva el monto y el saldo posterior encadenado, y el saldo sube igual', async () => {
    const { servicio, consultas } = crear({});
    await servicio.cancelar('c1', 'r1');
    const insert = consultas.find((c) => c.sql.includes(`'REINTEGRO'`));
    expect(insert?.parametros).toEqual(['k1', 'r1', '400000', '1400000']);
    const subida = consultas.find((c) =>
      c.sql.includes('UPDATE tarjeta_simulada'),
    );
    expect(subida?.parametros).toEqual(['k1', '1400000']);
  });

  it('sin tarjeta del PAGO responde 409 CONFLICTO y no escribe nada', async () => {
    const { servicio, eventos } = crear({ tarjeta: [] });
    const e = await error(servicio.cancelar('c1', 'r1'));
    expect(e).toBeInstanceOf(ErrorApi);
    expect(e.estadoHttp).toBe(409);
    expect(e.codigo).toBe('CONFLICTO');
    expect(eventos).not.toContain('insertar reintegro');
    expect(eventos).not.toContain('cancelar');
  });

  it('una tarjeta que no se puede bloquear también es 409 CONFLICTO', async () => {
    const { servicio } = crear({ tarjetaBloqueada: [] });
    const e = await error(servicio.cancelar('c1', 'r1'));
    expect(e.codigo).toBe('CONFLICTO');
  });

  it('una compra ajena o que no es compra responde 404', async () => {
    const { servicio, disponibilidad } = crear({ previas: [] });
    const e = await error(servicio.cancelar('c1', 'r1'));
    expect(e.estadoHttp).toBe(404);
    expect(e.codigo).toBe('NO_ENCONTRADO');
    expect(disponibilidad.bloquearVuelo).not.toHaveBeenCalled();
  });

  it('ya cancelada: 409 COMPRA_NO_CANCELABLE con el código y sin tocar el dinero', async () => {
    const { servicio, eventos } = crear({
      reserva: [{ codigo_reserva: 'R000123', estado: 'CANCELADA' }],
    });
    const e = await error(servicio.cancelar('c1', 'r1'));
    expect(e.estadoHttp).toBe(409);
    expect(e.codigo).toBe('COMPRA_NO_CANCELABLE');
    expect(e.message).toBe('La compra R000123 ya está cancelada.');
    expect(eventos).not.toContain('bloquear tarjeta');
    expect(eventos).not.toContain('anular check-in');
  });

  it.each([
    [EstadoVuelo.CANCELADO, 72],
    [EstadoVuelo.REALIZADO, -5],
    [EstadoVuelo.PROGRAMADO, -2],
  ])(
    'vuelo %s con salida a %s h: 409 «ya salió o fue cancelado»',
    async (estado, horas) => {
      const { servicio, eventos } = crear({
        vuelo: { estado, salida: new Date(Date.now() + horas * HORA) },
      });
      const e = await error(servicio.cancelar('c1', 'r1'));
      expect(e.codigo).toBe('COMPRA_NO_CANCELABLE');
      expect(e.message).toBe(
        'No puedes cancelar esta compra: el vuelo ya salió o fue cancelado.',
      );
      expect(eventos).not.toContain('bloquear tarjeta');
    },
  );

  it('faltan 1 hora o menos: 409 con la hora del origen', async () => {
    const { servicio, eventos } = crear({
      vuelo: {
        estado: EstadoVuelo.PROGRAMADO,
        salida: new Date(Date.now() + 40 * 60_000),
      },
    });
    const e = await error(servicio.cancelar('c1', 'r1'));
    expect(e.codigo).toBe('COMPRA_NO_CANCELABLE');
    // Una compra que no se cancela no pierde su check-in ni sus sillas.
    expect(eventos).not.toContain('anular check-in');
    expect(e.message).toMatch(
      /^No puedes cancelar esta compra\. Solo se puede cancelar hasta 1 hora antes de la salida\. El vuelo sale (hoy|el \d{2}\/\d{2}\/\d{4}) a las \d{2}:\d{2}, en menos de 1 hora\.$/,
    );
    expect(eventos).not.toContain('insertar reintegro');
  });

  it('manda tres correos: el del comprador con reintegro y los de los viajeros sin él', async () => {
    const { servicio, correo } = crear({
      correosViajeros: ['luis@correo.co', 'ANA@correo.co', 'luis@correo.co'],
    });
    await servicio.cancelar('c1', 'r1');
    const enviados = correo.enviar.mock.calls.map(
      ([c]) => c as { para: string; html: string },
    );
    expect(enviados.map((c) => c.para)).toEqual([
      'ana@correo.co',
      'luis@correo.co',
    ]);
    expect(enviados[0].html).toContain(
      'Reintegramos $400.000 a Débito •••• 4417.',
    );
    expect(enviados[1].html).not.toContain('Reintegramos');
    expect(enviados[1].html).not.toContain('4417');
  });

  it('CK11: los correos de quien tenía check-in confirmado llevan «Tu pasabordo quedó anulado»; el resto, no', async () => {
    const { servicio, correo } = crear({
      correosViajeros: ['ana@correo.co', 'luis@correo.co', 'Laura@correo.co'],
      anulados: ['t2'],
    });
    await servicio.cancelar('c1', 'r1');
    const porCorreo = new Map(
      correo.enviar.mock.calls.map(([c]) => {
        const x = c as { para: string; html: string };
        return [x.para, x.html.includes('Tu pasabordo quedó anulado.')];
      }),
    );
    // El comprador (ana) lo recibe porque alguien de su compra lo tenía.
    expect(porCorreo.get('ana@correo.co')).toBe(true);
    expect(porCorreo.get('luis@correo.co')).toBe(true);
    expect(porCorreo.get('Laura@correo.co')).toBe(false);
  });

  it('CK11: sin check-in confirmado ningún correo habla del pasabordo', async () => {
    const { servicio, correo } = crear({ anulados: [] });
    await servicio.cancelar('c1', 'r1');
    for (const [c] of correo.enviar.mock.calls) {
      expect((c as { html: string }).html).not.toContain('pasabordo');
    }
  });

  it('si el correo falla, la cancelación queda hecha', async () => {
    const { servicio, correo } = crear({});
    correo.enviar.mockImplementation(() => {
      throw new Error('sin red');
    });
    const r = await servicio.cancelar('c1', 'r1');
    expect(r.compra.etiqueta).toBe('CANCELADA');
  });

  it('no envía correos si algo falla antes del commit', async () => {
    const { servicio, correo } = crear({ tarjeta: [] });
    await error(servicio.cancelar('c1', 'r1'));
    expect(correo.enviar).not.toHaveBeenCalled();
  });
});
