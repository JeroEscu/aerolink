import { DataSource, EntityManager } from 'typeorm';
import { ErrorApi } from '../common/errores/error-api';
import { MensajesClienteService } from './mensajes-cliente.service';

const FECHA = new Date('2026-11-20T15:00:00.000Z');

function filaMuro(extra: Record<string, unknown> = {}) {
  return {
    id_mensaje: 'm1',
    contenido: 'Hola',
    fecha_hora: FECHA,
    estado: 'PENDIENTE',
    id_respuesta: null,
    contenido_respuesta: null,
    fecha_respuesta: null,
    nombres: null,
    apellidos: null,
    ...extra,
  };
}

function crear(opciones: {
  pendientes?: number;
  vistas?: string[];
  muro?: Record<string, unknown>[];
  noVistas?: number;
}) {
  const sentencias: { texto: string; parametros: unknown[] }[] = [];
  const query = jest.fn((sql: string, parametros: unknown[] = []) => {
    const texto = sql.replace(/\s+/g, ' ').trim();
    sentencias.push({ texto, parametros });
    if (texto.startsWith('UPDATE mensaje')) {
      const vistas = opciones.vistas ?? [];
      return Promise.resolve([
        vistas.map((id) => ({ id_mensaje: id })),
        vistas.length,
      ]);
    }
    if (texto.includes('FOR NO KEY UPDATE')) {
      return Promise.resolve([{ '?column?': 1 }]);
    }
    if (texto.includes("estado = 'PENDIENTE'")) {
      return Promise.resolve([{ total: String(opciones.pendientes ?? 0) }]);
    }
    if (texto.startsWith('INSERT INTO mensaje')) {
      return Promise.resolve([filaMuro({ contenido: parametros[1] })]);
    }
    if (texto.includes('fecha_vista IS NULL')) {
      return Promise.resolve([{ total: String(opciones.noVistas ?? 0) }]);
    }
    if (texto.includes('FROM mensaje m')) {
      return Promise.resolve(opciones.muro ?? []);
    }
    return Promise.resolve([]);
  });
  const manager = { query } as unknown as EntityManager;
  const dataSource = {
    query,
    transaction: jest.fn((cb: (m: EntityManager) => Promise<unknown>) =>
      cb(manager),
    ),
  } as unknown as DataSource;
  return { servicio: new MensajesClienteService(dataSource), sentencias };
}

describe('MensajesClienteService.enviar (MS4)', () => {
  it('bloquea la fila cliente primero, cuenta y luego inserta', async () => {
    const { servicio, sentencias } = crear({ pendientes: 2 });
    const mensaje = await servicio.enviar('c1', { contenido: 'Hola' });
    expect(sentencias[0].texto).toBe(
      'SELECT 1 FROM cliente WHERE id_cliente = $1 FOR NO KEY UPDATE',
    );
    expect(sentencias[1].texto).toContain('count(*)');
    expect(sentencias[2].texto).toMatch(/^INSERT INTO mensaje/);
    expect(sentencias[2].parametros).toEqual(['c1', 'Hola']);
    expect(mensaje).toEqual({
      id: 'm1',
      contenido: 'Hola',
      fechaHora: FECHA.toISOString(),
      estado: 'PENDIENTE',
      respuesta: null,
      marcado: null,
    });
  });

  it('con 3 pendientes responde 409 LIMITE_MENSAJES_PENDIENTES y no inserta', async () => {
    const { servicio, sentencias } = crear({ pendientes: 3 });
    const error = await servicio
      .enviar('c1', { contenido: 'Hola' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorApi);
    expect(error).toMatchObject({
      estadoHttp: 409,
      codigo: 'LIMITE_MENSAJES_PENDIENTES',
      message: 'Espera la respuesta de un administrador',
    });
    expect(sentencias.some((s) => s.texto.startsWith('INSERT'))).toBe(false);
  });

  it('con 2 pendientes todavía acepta', async () => {
    const { servicio } = crear({ pendientes: 2 });
    await expect(
      servicio.enviar('c1', { contenido: 'x' }),
    ).resolves.toBeDefined();
  });
});

describe('MensajesClienteService.abrir (MS6)', () => {
  it('marca solo las respuestas propias sin ver y las devuelve como nuevas', async () => {
    const { servicio, sentencias } = crear({
      vistas: ['r2'],
      muro: [
        filaMuro({
          id_mensaje: 'm1',
          estado: 'RESPONDIDO',
          id_respuesta: 'r1',
          contenido_respuesta: 'Vista antes',
          fecha_respuesta: FECHA,
          nombres: 'Carlos',
          apellidos: 'Medina Ruiz',
        }),
        filaMuro({
          id_mensaje: 'm2',
          estado: 'RESPONDIDO',
          id_respuesta: 'r2',
          contenido_respuesta: 'Nueva',
          fecha_respuesta: FECHA,
          nombres: 'Ana',
          apellidos: 'Gómez',
        }),
        filaMuro({ id_mensaje: 'm3' }),
      ],
    });
    const muro = await servicio.abrir('c1');
    expect(sentencias[0].texto).toMatch(
      /^UPDATE mensaje SET fecha_vista = now\(\) WHERE id_cliente = \$1 AND id_mensaje_original IS NOT NULL AND fecha_vista IS NULL AND contenido IS NOT NULL RETURNING id_mensaje$/,
    );
    expect(sentencias[0].parametros).toEqual(['c1']);
    expect(muro.pendientes).toBe(1);
    expect(muro.mensajes.map((m) => m.respuesta?.nueva)).toEqual([
      false,
      true,
      undefined,
    ]);
    expect(muro.mensajes[0].respuesta?.respondidoPor).toBe(
      'Carlos Medina Ruiz',
    );
    expect(muro.mensajes[2].respuesta).toBeNull();
    expect(muro.mensajes[2].marcado).toBeNull();
  });

  it('una marca sale como `marcado`, sin respuesta ni «Nueva» (MS7)', async () => {
    const { servicio } = crear({
      muro: [
        filaMuro({
          estado: 'RESPONDIDO',
          id_respuesta: 'r1',
          contenido_respuesta: null,
          fecha_respuesta: FECHA,
          nombres: 'Carlos',
          apellidos: 'Medina Ruiz',
        }),
      ],
    });
    const muro = await servicio.abrir('c1');
    expect(muro.mensajes[0].respuesta).toBeNull();
    expect(muro.mensajes[0].marcado).toEqual({
      por: 'Carlos Medina Ruiz',
      fechaHora: FECHA.toISOString(),
    });
    expect(muro.pendientes).toBe(0);
  });

  it('un muro vacío devuelve listas vacías', async () => {
    const { servicio } = crear({});
    await expect(servicio.abrir('c1')).resolves.toEqual({
      mensajes: [],
      pendientes: 0,
    });
  });
});

describe('MensajesClienteService.noVistas', () => {
  it('cuenta las respuestas sin ver del cliente', async () => {
    const { servicio, sentencias } = crear({ noVistas: 2 });
    await expect(servicio.noVistas('c1')).resolves.toEqual({ cantidad: 2 });
    expect(sentencias[0].parametros).toEqual(['c1']);
    expect(sentencias[0].texto).toContain('AND contenido IS NOT NULL');
  });
});
