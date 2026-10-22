import * as argon2 from 'argon2';
import { QueryFailedError } from 'typeorm';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import {
  AdministradoresService,
  FilaAdministrador,
  MENSAJE_NO_ENCONTRADO,
  MENSAJE_YA_COMPLETO,
} from './administradores.service';

// argon2 real: con la máquina cargada supera los 5 s por defecto de Jest.
jest.setTimeout(20_000);

const FILA: FilaAdministrador = {
  id_usuario: '0b0f3d4a-7e1c-4c43-9d57-1d3f0b9d6a11',
  correo: 'nuevo.admin@aerolink.com',
  usuario: 'adm_abcd1234',
  nombres: null,
  apellidos: null,
  estado: EstadoUsuario.PENDIENTE_REGISTRO,
  fecha_creacion: new Date('2026-10-19T15:00:00.000Z'),
};

function errorUnico(constraint: string): QueryFailedError {
  return new QueryFailedError('INSERT', [], {
    code: '23505',
    constraint,
  } as unknown as Error);
}

interface CorreoEnviado {
  para: string;
  asunto: string;
  html: string;
}

/** La temporal tal como la lee quien abre el correo (el HTML escapa `&`). */
function extraerTemporal(html: string): string {
  const [, escapada] = /Contraseña temporal: ([^<]+)</.exec(html)!;
  return escapada.replace(/&amp;/g, '&');
}

type Respuesta = (sql: string, parametros: unknown[]) => unknown;

function preparar(responder: Respuesta) {
  const consultas: { sql: string; parametros: unknown[] }[] = [];
  const dataSource = {
    query: jest.fn((sql: string, parametros: unknown[] = []) => {
      consultas.push({ sql, parametros });
      try {
        return Promise.resolve(responder(sql, parametros));
      } catch (error) {
        return Promise.reject(error as Error);
      }
    }),
  };
  const correo = { enviar: jest.fn<void, [CorreoEnviado]>() };
  const config = { getOrThrow: jest.fn(() => 'http://localhost:4200/') };
  const servicio = new AdministradoresService(
    dataSource as never,
    correo as never,
    config as never,
  );
  return { servicio, dataSource, correo, consultas };
}

const esInsert = (sql: string) => sql.includes('INSERT INTO usuario');

describe('AdministradoresService.crear (HU-6)', () => {
  it('crea la cuenta pendiente con la temporal en argon2id y envía el correo (HU-6.1, HU-6.8)', async () => {
    const { servicio, correo, consultas } = preparar((sql) =>
      esInsert(sql) ? [FILA] : [],
    );

    const dto = await servicio.crear('nuevo.admin@aerolink.com');

    expect(dto).toEqual({
      id: FILA.id_usuario,
      correo: FILA.correo,
      usuario: null,
      nombreCompleto: null,
      estado: EstadoUsuario.PENDIENTE_REGISTRO,
      fechaCreacion: '2026-10-19T15:00:00.000Z',
    });
    expect(JSON.stringify(dto)).not.toContain('contrasena');

    const insert = consultas.find((c) => esInsert(c.sql))!;
    const [usuarioProvisional, correoGuardado, hash] = insert.parametros as [
      string,
      string,
      string,
    ];
    expect(usuarioProvisional).toMatch(/^adm_[a-z0-9]{8}$/);
    expect(correoGuardado).toBe('nuevo.admin@aerolink.com');
    expect(hash.startsWith('$argon2id$')).toBe(true);

    expect(correo.enviar).toHaveBeenCalledTimes(1);
    const enviado = correo.enviar.mock.calls[0][0];
    expect(enviado.para).toBe(FILA.correo);
    expect(enviado.html).toContain(
      'href="http://localhost:4200/iniciar-sesion"',
    );
    expect(enviado.html).not.toContain(usuarioProvisional);
    // La temporal del correo es la que se guardó como hash.
    const temporal = extraerTemporal(enviado.html);
    expect(temporal).toHaveLength(16);
    expect(await argon2.verify(hash, temporal)).toBe(true);
    // Y el hash no contiene la temporal en claro.
    expect(hash).not.toContain(temporal);
  });

  it('responde 409 por correo repetido sin crear ni enviar nada (HU-6.2)', async () => {
    const { servicio, correo, consultas } = preparar((sql) =>
      sql.includes('SELECT 1') ? [{ '?column?': 1 }] : [],
    );

    await expect(servicio.crear('ya@existe.co')).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: CODIGOS_ERROR.DATO_REPETIDO,
      errores: [{ campo: 'correo', mensaje: 'Ese correo ya está registrado.' }],
    });
    expect(consultas.some((c) => esInsert(c.sql))).toBe(false);
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('la consulta previa compara sin distinguir mayúsculas y cubre a eliminados y a root (HU-6.2)', async () => {
    const { servicio, consultas } = preparar((sql) =>
      esInsert(sql) ? [FILA] : [],
    );
    await servicio.crear('a@b.co');
    const previa = consultas[0].sql;
    expect(previa).toContain('lower(correo) = $1');
    expect(previa).not.toContain('eliminado');
    expect(previa).not.toContain('tipo');
  });

  it('reintenta con otro usuario provisional si choca (hasta 3 veces)', async () => {
    let inserts = 0;
    const { servicio, correo } = preparar((sql) => {
      if (!esInsert(sql)) {
        return [];
      }
      inserts += 1;
      if (inserts < 3) {
        throw errorUnico('uq_usuario_usuario');
      }
      return [FILA];
    });

    await expect(servicio.crear('a@b.co')).resolves.toBeDefined();
    expect(inserts).toBe(3);
    expect(correo.enviar).toHaveBeenCalledTimes(1);
  });

  it('si el usuario provisional choca 3 veces, propaga el error y no envía correo', async () => {
    const { servicio, correo } = preparar((sql) => {
      if (esInsert(sql)) {
        throw errorUnico('uq_usuario_usuario');
      }
      return [];
    });

    await expect(servicio.crear('a@b.co')).rejects.toBeInstanceOf(
      QueryFailedError,
    );
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('traduce el 23505 del correo (carrera) a 409 y no envía correo', async () => {
    const { servicio, correo } = preparar((sql) => {
      if (esInsert(sql)) {
        throw errorUnico('uq_usuario_correo');
      }
      return [];
    });

    await expect(servicio.crear('a@b.co')).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: CODIGOS_ERROR.DATO_REPETIDO,
    });
    expect(correo.enviar).not.toHaveBeenCalled();
  });
});

describe('AdministradoresService.reenviarClave (HU-6.5, HU-6.6)', () => {
  const esUpdate = (sql: string) => sql.includes('UPDATE usuario');

  it('guarda un hash nuevo y envía el correo de reenvío', async () => {
    const { servicio, correo, consultas } = preparar((sql) =>
      esUpdate(sql) ? [[{ correo: FILA.correo }], 1] : [],
    );

    const respuesta = await servicio.reenviarClave(FILA.id_usuario);

    expect(respuesta).toEqual({
      mensaje: `Enviamos una nueva clave inicial a ${FILA.correo}.`,
    });
    const update = consultas.find((c) => esUpdate(c.sql))!;
    expect(update.sql).toContain("estado = 'PENDIENTE_REGISTRO'");
    expect(update.sql).toContain("tipo = 'ADMINISTRADOR'");
    const [id, hash] = update.parametros as [string, string];
    expect(id).toBe(FILA.id_usuario);
    expect(hash.startsWith('$argon2id$')).toBe(true);

    const enviado = correo.enviar.mock.calls[0][0];
    expect(enviado.asunto).toBe('Tu nueva clave inicial de Aerolink');
    const temporal = extraerTemporal(enviado.html);
    expect(temporal).toHaveLength(16);
    expect(await argon2.verify(hash, temporal)).toBe(true);
  });

  it('responde 409 si la cuenta ya no está pendiente y no envía correo', async () => {
    const { servicio, correo } = preparar((sql) => {
      if (esUpdate(sql)) {
        return [[], 0];
      }
      return [{ estado: EstadoUsuario.ACTIVO }];
    });

    await expect(servicio.reenviarClave(FILA.id_usuario)).rejects.toMatchObject(
      {
        estadoHttp: 409,
        codigo: CODIGOS_ERROR.CONFLICTO,
        message: MENSAJE_YA_COMPLETO,
      },
    );
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('responde 404 si no existe, está eliminado o no es un administrador', async () => {
    const { servicio, correo } = preparar((sql) =>
      esUpdate(sql) ? [[], 0] : [],
    );

    const error = (await servicio
      .reenviarClave(FILA.id_usuario)
      .catch((e: unknown) => e)) as ErrorApi;
    expect(error).toBeInstanceOf(ErrorApi);
    expect(error.estadoHttp).toBe(404);
    expect(error.message).toBe(MENSAJE_NO_ENCONTRADO);
    expect(correo.enviar).not.toHaveBeenCalled();
  });
});

describe('AdministradoresService.listar (HU-8.1)', () => {
  const filaActiva: FilaAdministrador = {
    ...FILA,
    usuario: 'ana.admin',
    nombres: 'Ana María',
    apellidos: 'Pérez',
    estado: EstadoUsuario.ACTIVO,
  };

  it('devuelve la página, el total y el tamaño fijo de 10, con el nombre completo', async () => {
    const { servicio, consultas } = preparar((sql) =>
      sql.includes('count(*)') ? [{ total: 23 }] : [filaActiva, FILA],
    );

    const pagina = await servicio.listar({});

    expect(pagina).toMatchObject({ total: 23, pagina: 1, tamano: 10 });
    expect(pagina.elementos[0]).toMatchObject({
      usuario: 'ana.admin',
      nombreCompleto: 'Ana María Pérez',
    });
    expect(pagina.elementos[1]).toMatchObject({
      usuario: null,
      nombreCompleto: null,
    });
    const listado = consultas[1];
    expect(listado.sql).toContain('ORDER BY fecha_creacion DESC, id_usuario');
    expect(listado.sql).toContain(
      "tipo = 'ADMINISTRADOR' AND eliminado = false",
    );
    expect(listado.parametros).toEqual([0]);
  });

  it('filtra por estado con parámetro y calcula el desplazamiento de la página', async () => {
    const { servicio, consultas } = preparar((sql) =>
      sql.includes('count(*)') ? [{ total: 25 }] : [],
    );

    const pagina = await servicio.listar({
      estado: EstadoUsuario.BLOQUEADO,
      pagina: 3,
    });

    expect(pagina).toEqual({ elementos: [], total: 25, pagina: 3, tamano: 10 });
    expect(consultas[0].sql).toContain('estado = $1');
    expect(consultas[0].parametros).toEqual(['BLOQUEADO']);
    expect(consultas[1].sql).toContain('OFFSET $2');
    expect(consultas[1].parametros).toEqual(['BLOQUEADO', 20]);
  });
});

describe('AdministradoresService.desactivar y reactivar (HU-8.2, HU-8.3)', () => {
  const esUpdate = (sql: string) => sql.includes('UPDATE usuario');
  const activo = { ...FILA, estado: EstadoUsuario.ACTIVO, usuario: 'ana' };

  it('desactivar usa una sentencia condicionada a ACTIVO o BLOQUEADO y devuelve el DTO', async () => {
    const { servicio, consultas } = preparar((sql) =>
      esUpdate(sql)
        ? [[{ ...activo, estado: EstadoUsuario.DESACTIVADO }], 1]
        : [],
    );

    const dto = await servicio.desactivar(FILA.id_usuario);

    expect(dto.estado).toBe(EstadoUsuario.DESACTIVADO);
    expect(consultas[0].sql).toContain("estado IN ('ACTIVO', 'BLOQUEADO')");
    expect(consultas[0].parametros).toEqual([FILA.id_usuario]);
  });

  it('reactivar deja ACTIVO con los intentos en 0, solo desde DESACTIVADO', async () => {
    const { servicio, consultas } = preparar((sql) =>
      esUpdate(sql) ? [[activo], 1] : [],
    );

    const dto = await servicio.reactivar(FILA.id_usuario);

    expect(dto.estado).toBe(EstadoUsuario.ACTIVO);
    expect(consultas[0].sql).toContain('intentos_fallidos = 0');
    expect(consultas[0].sql).toContain("estado = 'DESACTIVADO'");
  });

  it.each([
    ['desactivar', EstadoUsuario.PENDIENTE_REGISTRO],
    ['desactivar', EstadoUsuario.DESACTIVADO],
    ['reactivar', EstadoUsuario.ACTIVO],
    ['reactivar', EstadoUsuario.BLOQUEADO],
    ['reactivar', EstadoUsuario.PENDIENTE_REGISTRO],
  ] as const)('%s desde %s responde 409 CONFLICTO', async (accion, estado) => {
    const { servicio } = preparar((sql) =>
      esUpdate(sql) ? [[], 0] : [{ estado }],
    );
    await expect(servicio[accion](FILA.id_usuario)).rejects.toMatchObject({
      estadoHttp: 409,
      codigo: CODIGOS_ERROR.CONFLICTO,
    });
  });

  it.each(['desactivar', 'reactivar'] as const)(
    '%s responde 404 si no existe, está eliminado o no es administrador',
    async (accion) => {
      const { servicio } = preparar((sql) => (esUpdate(sql) ? [[], 0] : []));
      await expect(servicio[accion](FILA.id_usuario)).rejects.toMatchObject({
        estadoHttp: 404,
        message: MENSAJE_NO_ENCONTRADO,
      });
    },
  );
});

describe('AdministradoresService.eliminar (HU-8.4, HU-8.5)', () => {
  const esBorrado = (sql: string) => sql.includes('DELETE FROM usuario');
  const esLogico = (sql: string) => sql.includes('eliminado = true');

  it('borra físicamente a un pendiente y no intenta el borrado lógico', async () => {
    const { servicio, consultas } = preparar((sql) =>
      esBorrado(sql) ? [[{ id_usuario: FILA.id_usuario }], 1] : [],
    );

    await expect(servicio.eliminar(FILA.id_usuario)).resolves.toBeUndefined();

    expect(consultas).toHaveLength(1);
    expect(consultas[0].sql).toContain("estado = 'PENDIENTE_REGISTRO'");
  });

  it('si no es pendiente, lo elimina lógicamente (DESACTIVADO y eliminado)', async () => {
    const { servicio, consultas } = preparar((sql) =>
      esBorrado(sql)
        ? [[], 0]
        : esLogico(sql)
          ? [[{ id_usuario: 'x' }], 1]
          : [],
    );

    await servicio.eliminar(FILA.id_usuario);

    expect(consultas).toHaveLength(2);
    expect(consultas[1].sql).toContain("estado = 'DESACTIVADO'");
    expect(consultas[1].sql).toContain("estado <> 'PENDIENTE_REGISTRO'");
  });

  it('responde 404 si no existe o ya está eliminado', async () => {
    const { servicio } = preparar((sql) =>
      esBorrado(sql) || esLogico(sql) ? [[], 0] : [],
    );
    await expect(servicio.eliminar(FILA.id_usuario)).rejects.toMatchObject({
      estadoHttp: 404,
      message: MENSAJE_NO_ENCONTRADO,
    });
  });
});
