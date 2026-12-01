import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { ErrorApi } from '../common/errores/error-api';
import { CorreoParaEnviar, CorreoService } from '../correo/correo.service';
import { MensajesAdminService } from './mensajes-admin.service';

const FECHA = new Date('2026-11-20T15:00:00.000Z');
const ID = '0d9f6c2e-3b1a-4c55-9d7e-8a1b2c3d4e5f';

const filaMuro = (extra: Record<string, unknown> = {}) => ({
  id_mensaje: ID,
  contenido: 'Hola',
  fecha_hora: FECHA,
  estado: 'PENDIENTE',
  id_respuesta: null,
  contenido_respuesta: null,
  fecha_respuesta: null,
  nombres: null,
  apellidos: null,
  ...extra,
});

const respondida = filaMuro({
  estado: 'RESPONDIDO',
  id_respuesta: 'r1',
  contenido_respuesta: 'Listo',
  fecha_respuesta: FECHA,
  nombres: 'Luis',
  apellidos: 'Mora',
});

interface Opciones {
  /** Filas que devuelve el UPDATE condicionado. */
  actualizadas?: { id_cliente: string }[];
  /** Fila de `leerMensajeMuro`; `null` = no existe. */
  mensaje?: Record<string, unknown> | null;
  fallaInsert?: Error;
  /** Dueño del mensaje en `abrir`; `null` = no existe. */
  dueno?: Record<string, unknown> | null;
  muro?: Record<string, unknown>[];
  bandeja?: Record<string, unknown>[];
  total?: number;
}

function crear(opciones: Opciones = {}) {
  const sentencias: { texto: string; parametros: unknown[] }[] = [];
  const query = jest.fn((sql: string, parametros: unknown[] = []) => {
    const texto = sql.replace(/\s+/g, ' ').trim();
    sentencias.push({ texto, parametros });
    if (texto.startsWith('UPDATE mensaje')) {
      const filas = opciones.actualizadas ?? [{ id_cliente: 'c1' }];
      return Promise.resolve([filas, filas.length]);
    }
    if (texto.startsWith('INSERT INTO mensaje')) {
      return opciones.fallaInsert
        ? Promise.reject(opciones.fallaInsert)
        : Promise.resolve([]);
    }
    if (texto.startsWith('SELECT correo FROM usuario')) {
      return Promise.resolve([{ correo: 'cli@correo.co' }]);
    }
    if (
      texto.includes(
        'WHERE m.id_mensaje = $1 AND m.id_mensaje_original IS NULL',
      ) &&
      texto.includes('r.id_mensaje AS id_respuesta')
    ) {
      return Promise.resolve(
        opciones.mensaje === null ? [] : [opciones.mensaje ?? filaMuro()],
      );
    }
    if (texto.includes('SELECT m.id_cliente, c.usuario')) {
      return Promise.resolve(
        opciones.dueno === null
          ? []
          : [
              opciones.dueno ?? {
                id_cliente: 'c1',
                usuario: 'ana',
                nombres: 'Ana',
                apellidos: 'Pérez',
              },
            ],
      );
    }
    if (texto.includes('WHERE m.id_cliente = $1')) {
      return Promise.resolve(opciones.muro ?? [filaMuro()]);
    }
    if (texto.startsWith('SELECT count(*)')) {
      return Promise.resolve([{ total: String(opciones.total ?? 0) }]);
    }
    if (texto.includes('LIMIT $2 OFFSET $3')) {
      return Promise.resolve(opciones.bandeja ?? []);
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
  const enviar = jest.fn<void, [CorreoParaEnviar]>();
  const correo = { enviar } as unknown as CorreoService;
  const config = {
    getOrThrow: () => 'http://localhost:4200/',
  } as unknown as ConfigService;
  return {
    servicio: new MensajesAdminService(dataSource, correo, config),
    sentencias,
    enviar,
  };
}

const fila = (n: number, extra: Record<string, unknown> = {}) => ({
  id_mensaje: `m${n}`,
  contenido: `Texto   largo\n${n}`,
  fecha_hora: FECHA,
  estado: 'PENDIENTE',
  usuario: 'ana',
  nombres_cliente: 'Ana',
  apellidos_cliente: 'Pérez',
  nombres: null,
  apellidos: null,
  sin_respuesta: false,
  ...extra,
});

describe('MensajesAdminService.bandeja', () => {
  it('por defecto trae PENDIENTE, página 1, del más antiguo al más reciente', async () => {
    const { servicio, sentencias } = crear({ total: 12, bandeja: [fila(1)] });
    const pagina = await servicio.bandeja({});
    const consulta = sentencias.find((s) => s.texto.includes('LIMIT'))!;
    expect(consulta.texto).toContain(
      'ORDER BY m.fecha_hora ASC, m.id_mensaje ASC',
    );
    expect(consulta.parametros).toEqual(['PENDIENTE', 10, 0]);
    expect(pagina).toEqual({
      elementos: [
        {
          id: 'm1',
          cliente: { nombre: 'Ana Pérez', usuario: 'ana' },
          fechaHora: FECHA.toISOString(),
          extracto: 'Texto largo 1',
          estado: 'PENDIENTE',
          respondidoPor: null,
          sinRespuesta: false,
        },
      ],
      total: 12,
      pagina: 1,
      tamano: 10,
    });
  });

  it('RESPONDIDO página 2 salta 10 y trae quién respondió', async () => {
    const { servicio, sentencias } = crear({
      total: 12,
      bandeja: [
        fila(11, { estado: 'RESPONDIDO', nombres: 'Luis', apellidos: 'Mora' }),
      ],
    });
    const pagina = await servicio.bandeja({ estado: 'RESPONDIDO', pagina: 2 });
    const consulta = sentencias.find((s) => s.texto.includes('LIMIT'))!;
    expect(consulta.parametros).toEqual(['RESPONDIDO', 10, 10]);
    expect(consulta.texto).toContain(
      'ORDER BY r.fecha_hora DESC, m.id_mensaje DESC',
    );
    expect(consulta.texto).not.toContain('m.fecha_hora ASC');
    expect(pagina.elementos[0].respondidoPor).toBe('Luis Mora');
    expect(pagina.pagina).toBe(2);
  });

  it('una marca sale con `sinRespuesta` y el nombre de quien marcó', async () => {
    const { servicio } = crear({
      total: 1,
      bandeja: [
        fila(1, {
          estado: 'RESPONDIDO',
          nombres: 'Luis',
          apellidos: 'Mora',
          sin_respuesta: true,
        }),
      ],
    });
    const pagina = await servicio.bandeja({ estado: 'RESPONDIDO' });
    expect(pagina.elementos[0]).toMatchObject({
      respondidoPor: 'Luis Mora',
      sinRespuesta: true,
    });
  });

  it('una página fuera de rango trae elementos vacíos', async () => {
    const { servicio } = crear({ total: 3, bandeja: [] });
    const pagina = await servicio.bandeja({ pagina: 9 });
    expect(pagina.elementos).toEqual([]);
    expect(pagina.total).toBe(3);
  });
});

describe('MensajesAdminService.pendientes', () => {
  it('cuenta los pendientes de todos los clientes', async () => {
    const { servicio, sentencias } = crear({ total: 7 });
    expect(await servicio.pendientes()).toEqual({ cantidad: 7 });
    expect(sentencias[0].texto).toContain("estado = 'PENDIENTE'");
    expect(sentencias[0].texto).not.toContain('id_cliente');
  });
});

describe('MensajesAdminService.abrir', () => {
  it('devuelve el mensaje, el cliente y el muro sin marcar nada', async () => {
    const { servicio, sentencias } = crear();
    const abierto = await servicio.abrir(ID);
    expect(abierto.cliente).toEqual({ nombre: 'Ana Pérez', usuario: 'ana' });
    expect(abierto.mensaje.id).toBe(ID);
    expect(abierto.muro).toHaveLength(1);
    expect(abierto.mensaje.respuesta).toBeNull();
    expect(sentencias.some((s) => s.texto.startsWith('UPDATE'))).toBe(false);
  });

  it('404 para un id que no es UUID', async () => {
    const { servicio } = crear();
    const error = await servicio.abrir('x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorApi);
    expect(error).toMatchObject({
      estadoHttp: 404,
      codigo: 'NO_ENCONTRADO',
      message: 'El mensaje no existe',
    });
  });

  it('404 para un id inexistente o de una respuesta', async () => {
    const { servicio } = crear({ dueno: null });
    await expect(servicio.abrir(ID)).rejects.toMatchObject({
      estadoHttp: 404,
    });
  });
});

describe('MensajesAdminService.responder', () => {
  it('actualiza con UPDATE condicionado, inserta la respuesta y envía el correo', async () => {
    const { servicio, sentencias, enviar } = crear({ mensaje: respondida });
    const resultado = await servicio.responder('a1', ID, {
      contenido: 'Listo',
    });
    expect(sentencias[0].texto).toContain(
      "WHERE id_mensaje = $1 AND id_mensaje_original IS NULL AND estado = 'PENDIENTE'",
    );
    expect(sentencias[1].texto).toMatch(/^INSERT INTO mensaje/);
    expect(sentencias[1].parametros).toEqual(['c1', 'a1', ID, 'Listo']);
    expect(resultado.estado).toBe('RESPONDIDO');
    expect(resultado.respuesta).toMatchObject({
      contenido: 'Listo',
      respondidoPor: 'Luis Mora',
      nueva: false,
    });
    expect(enviar).toHaveBeenCalledTimes(1);
    const correo = enviar.mock.calls[0][0];
    expect(correo.para).toBe('cli@correo.co');
    expect(correo.asunto).toBe('Tienes una respuesta de un administrador');
    expect(correo.html).toContain('href="http://localhost:4200/mensajes"');
    expect(correo.html).not.toContain('Listo');
  });

  it('409 con nombres y apellidos de quien respondió primero, sin correo', async () => {
    const { servicio, enviar } = crear({
      actualizadas: [],
      mensaje: respondida,
    });
    const error = await servicio
      .responder('a2', ID, { contenido: 'Tarde' })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({
      estadoHttp: 409,
      codigo: 'MENSAJE_YA_RESPONDIDO',
      message: 'Este mensaje ya fue respondido por Luis Mora',
    });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('404 si no existe o es una respuesta', async () => {
    const { servicio } = crear({ actualizadas: [], mensaje: null });
    await expect(
      servicio.responder('a', ID, { contenido: 'x' }),
    ).rejects.toMatchObject({ estadoHttp: 404, codigo: 'NO_ENCONTRADO' });
  });

  it('404 si el id no es UUID', async () => {
    const { servicio } = crear();
    await expect(
      servicio.responder('a', 'no-uuid', { contenido: 'x' }),
    ).rejects.toMatchObject({ estadoHttp: 404 });
  });

  it('traduce el 23505 del índice único a 409 con el nombre del primero', async () => {
    const fallo = new QueryFailedError('INSERT', [], {
      code: '23505',
      constraint: 'uq_mensaje_respuesta',
    } as unknown as Error);
    const { servicio, enviar } = crear({
      fallaInsert: fallo,
      mensaje: respondida,
    });
    const error = await servicio
      .responder('a2', ID, { contenido: 'Tarde' })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({
      estadoHttp: 409,
      codigo: 'MENSAJE_YA_RESPONDIDO',
      message: 'Este mensaje ya fue respondido por Luis Mora',
    });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('otro error de la base no se traduce', async () => {
    const { servicio } = crear({ fallaInsert: new Error('boom') });
    await expect(
      servicio.responder('a', ID, { contenido: 'x' }),
    ).rejects.toThrow('boom');
  });
});

const marcada = filaMuro({
  estado: 'RESPONDIDO',
  id_respuesta: 'r1',
  contenido_respuesta: null,
  fecha_respuesta: FECHA,
  nombres: 'Luis',
  apellidos: 'Mora',
});

describe('MensajesAdminService.marcar', () => {
  it('actualiza condicionado, inserta una respuesta de contenido nulo y no envía correo', async () => {
    const { servicio, sentencias, enviar } = crear({ mensaje: marcada });
    const resultado = await servicio.marcar('a1', ID);
    expect(sentencias[0].texto).toContain(
      "WHERE id_mensaje = $1 AND id_mensaje_original IS NULL AND estado = 'PENDIENTE'",
    );
    expect(sentencias[1].texto).toMatch(/^INSERT INTO mensaje/);
    expect(sentencias[1].parametros).toEqual(['c1', 'a1', ID, null]);
    expect(sentencias.some((s) => s.texto.startsWith('SELECT correo'))).toBe(
      false,
    );
    expect(resultado.estado).toBe('RESPONDIDO');
    expect(resultado.respuesta).toBeNull();
    expect(resultado.marcado).toEqual({
      por: 'Luis Mora',
      fechaHora: FECHA.toISOString(),
    });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('409 con el nombre de quien respondió o marcó primero', async () => {
    const { servicio, enviar } = crear({ actualizadas: [], mensaje: marcada });
    await expect(servicio.marcar('a2', ID)).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: 'MENSAJE_YA_RESPONDIDO',
      message: 'Este mensaje ya fue respondido por Luis Mora',
    });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('responder un mensaje ya marcado da 409', async () => {
    const { servicio, enviar } = crear({ actualizadas: [], mensaje: marcada });
    await expect(
      servicio.responder('a2', ID, { contenido: 'Tarde' }),
    ).rejects.toMatchObject({
      estadoHttp: 409,
      message: 'Este mensaje ya fue respondido por Luis Mora',
    });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('404 si no existe o es una respuesta, y si el id no es UUID', async () => {
    const { servicio } = crear({ actualizadas: [], mensaje: null });
    await expect(servicio.marcar('a', ID)).rejects.toMatchObject({
      estadoHttp: 404,
      codigo: 'NO_ENCONTRADO',
    });
    await expect(servicio.marcar('a', 'no-uuid')).rejects.toMatchObject({
      estadoHttp: 404,
    });
  });

  it('traduce el 23505 del índice único a 409', async () => {
    const fallo = new QueryFailedError('INSERT', [], {
      code: '23505',
      constraint: 'uq_mensaje_respuesta',
    } as unknown as Error);
    const { servicio, enviar } = crear({
      fallaInsert: fallo,
      mensaje: marcada,
    });
    await expect(servicio.marcar('a2', ID)).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: 'MENSAJE_YA_RESPONDIDO',
      message: 'Este mensaje ya fue respondido por Luis Mora',
    });
    expect(enviar).not.toHaveBeenCalled();
  });
});
