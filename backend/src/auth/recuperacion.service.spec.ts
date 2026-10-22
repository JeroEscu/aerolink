import { createHash } from 'node:crypto';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { ErrorApi } from '../common/errores/error-api';
import {
  MAXIMO_SOLICITUDES_POR_HORA,
  MENSAJE_ENLACE_INVALIDO,
  MENSAJE_RESTABLECIDA,
  MENSAJE_SOLICITUD,
  RecuperacionService,
  hashDeToken,
} from './recuperacion.service';

const AHORA = new Date('2026-10-18T12:00:00.000Z');

interface Llamada {
  sql: string;
  parametros: unknown[];
}

/**
 * `cuentas`: filas de la búsqueda de cuenta elegible. `recientes`: solicitudes
 * de la última hora. `enlaces`: filas que devuelve la búsqueda del enlace.
 */
function preparar(
  opciones: {
    cuentas?: { id_usuario: string; correo: string }[];
    recientes?: number;
    enlaces?: {
      id_recuperacion: string;
      id_usuario: string;
      estado: EstadoUsuario;
      eliminado: boolean;
    }[];
  } = {},
) {
  const llamadasTransaccion: Llamada[] = [];
  const responder = (sql: string) => {
    if (sql.includes('count(*)')) {
      return Promise.resolve([{ total: opciones.recientes ?? 0 }]);
    }
    if (sql.includes('JOIN usuario')) {
      return Promise.resolve(opciones.enlaces ?? []);
    }
    if (sql.includes('lower(correo)')) {
      return Promise.resolve(opciones.cuentas ?? []);
    }
    return Promise.resolve([]);
  };
  const manager = {
    query: jest.fn((sql: string, parametros: unknown[] = []) => {
      llamadasTransaccion.push({ sql, parametros });
      return responder(sql);
    }),
  };
  const dataSource = {
    query: jest.fn(responder),
    transaction: jest.fn((cb: (m: typeof manager) => Promise<unknown>) =>
      cb(manager),
    ),
  };
  const correo = { enviar: jest.fn() };
  const config = {
    getOrThrow: jest.fn(() => 'http://localhost:4200/'),
  };
  const servicio = new RecuperacionService(
    dataSource as never,
    correo as never,
    config as never,
  );
  const hacen = (fragmento: string) =>
    llamadasTransaccion.filter((l) => l.sql.includes(fragmento));
  return { servicio, dataSource, manager, correo, hacen, llamadasTransaccion };
}

const cuenta = { id_usuario: 'u-1', correo: 'ana@correo.co' };
const enlaceDe = (estado: EstadoUsuario, eliminado = false) => ({
  id_recuperacion: 'r-1',
  id_usuario: 'u-1',
  estado,
  eliminado,
});

beforeEach(() => {
  // Solo se falsea Date: argon2 y las promesas necesitan el resto real.
  jest.useFakeTimers({
    now: AHORA,
    doNotFake: [
      'nextTick',
      'setImmediate',
      'clearImmediate',
      'setTimeout',
      'clearTimeout',
      'setInterval',
      'clearInterval',
      'queueMicrotask',
      'performance',
      'hrtime',
    ],
  });
});
afterEach(() => {
  jest.useRealTimers();
});

describe('RecuperacionService.solicitar', () => {
  it('cuenta elegible: crea el enlace, envía el correo y responde el mensaje genérico', async () => {
    const { servicio, correo } = preparar({ cuentas: [cuenta] });
    const r = await servicio.solicitar(' Ana@Correo.CO ');
    expect(r).toEqual({ mensaje: MENSAJE_SOLICITUD });
    expect(correo.enviar).toHaveBeenCalledTimes(1);
    const enviado = (
      correo.enviar.mock.calls as [{ para: string; html: string }][]
    )[0][0];
    expect(enviado.para).toBe('ana@correo.co');
    expect(enviado.html).toContain(
      'http://localhost:4200/restablecer-contrasena?token=',
    );
  });

  it('busca solo ACTIVO o BLOQUEADO y no eliminadas, por correo en minúsculas', async () => {
    const { servicio, dataSource } = preparar();
    await servicio.solicitar(' Ana@Correo.CO ');
    const [sql, parametros] = dataSource.query.mock.calls[0] as [
      string,
      unknown[],
    ];
    expect(sql).toContain("estado IN ('ACTIVO', 'BLOQUEADO')");
    expect(sql).toContain('eliminado = false');
    expect(parametros).toEqual(['ana@correo.co']);
  });

  it('sin cuenta elegible (inexistente, pendiente, desactivada o eliminada): mismo cuerpo, sin correo ni escritura', async () => {
    const { servicio, correo, dataSource } = preparar({ cuentas: [] });
    const r = await servicio.solicitar('nadie@correo.co');
    expect(r).toEqual({ mensaje: MENSAJE_SOLICITUD });
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('guarda solo el SHA-256 y el token del correo corresponde a ese hash', async () => {
    const { servicio, correo, hacen } = preparar({ cuentas: [cuenta] });
    await servicio.solicitar('ana@correo.co');
    const [insertar] = hacen('INSERT INTO recuperacion_contrasena');
    const [idUsuario, tokenHash] = insertar.parametros as [string, string];
    expect(idUsuario).toBe('u-1');
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);

    const html = (correo.enviar.mock.calls as [{ html: string }][])[0][0].html;
    const token = /token=([^"&]+)/.exec(html)?.[1] as string;
    // 32 bytes en base64url: 43 caracteres sin relleno.
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(tokenHash).not.toContain(token);
    // El token en claro no se pasa a ninguna consulta.
    const todas = JSON.stringify(hacen('').map((l) => [l.sql, l.parametros]));
    expect(todas).not.toContain(token);
  });

  it('vigencia de 1 hora desde ahora', async () => {
    const { servicio, hacen } = preparar({ cuentas: [cuenta] });
    await servicio.solicitar('ana@correo.co');
    const [, , creacion, expiracion] = hacen(
      'INSERT INTO recuperacion_contrasena',
    )[0].parametros as [string, string, Date, Date];
    expect(creacion).toEqual(AHORA);
    expect(expiracion.getTime() - creacion.getTime()).toBe(60 * 60 * 1000);
  });

  it('cada solicitud genera un token distinto', async () => {
    const { servicio, hacen } = preparar({ cuentas: [cuenta] });
    await servicio.solicitar('ana@correo.co');
    await servicio.solicitar('ana@correo.co');
    const hashes = hacen('INSERT INTO recuperacion_contrasena').map(
      (l) => l.parametros[1],
    );
    expect(new Set(hashes).size).toBe(2);
  });

  it('invalida los enlaces anteriores antes de crear el nuevo', async () => {
    const { servicio, llamadasTransaccion } = preparar({ cuentas: [cuenta] });
    await servicio.solicitar('ana@correo.co');
    const orden = llamadasTransaccion.map((l) => l.sql);
    const invalidar = orden.findIndex((s) => s.includes('SET usado = true'));
    const insertar = orden.findIndex((s) => s.includes('INSERT INTO'));
    expect(invalidar).toBeGreaterThanOrEqual(0);
    expect(invalidar).toBeLessThan(insertar);
    expect(llamadasTransaccion[invalidar].sql).toContain('usado = false');
  });

  it('bloquea la fila de la cuenta para contar sin carreras', async () => {
    const { servicio, llamadasTransaccion } = preparar({ cuentas: [cuenta] });
    await servicio.solicitar('ana@correo.co');
    expect(llamadasTransaccion[0].sql).toContain('FOR UPDATE');
  });

  it(`con ${MAXIMO_SOLICITUDES_POR_HORA} solicitudes en la última hora: mismo cuerpo, sin correo ni escritura`, async () => {
    const { servicio, correo, hacen } = preparar({
      cuentas: [cuenta],
      recientes: MAXIMO_SOLICITUDES_POR_HORA,
    });
    const r = await servicio.solicitar('ana@correo.co');
    expect(r).toEqual({ mensaje: MENSAJE_SOLICITUD });
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(hacen('INSERT INTO')).toHaveLength(0);
    expect(hacen('SET usado = true')).toHaveLength(0);
  });

  it('con 2 solicitudes en la última hora todavía envía la tercera', async () => {
    const { servicio, correo } = preparar({ cuentas: [cuenta], recientes: 2 });
    await servicio.solicitar('ana@correo.co');
    expect(correo.enviar).toHaveBeenCalledTimes(1);
  });

  it('cuenta las solicitudes de la última hora', async () => {
    const { servicio, hacen } = preparar({ cuentas: [cuenta] });
    await servicio.solicitar('ana@correo.co');
    const [, desde] = hacen('count(*)')[0].parametros as [string, Date];
    expect(desde).toEqual(new Date(AHORA.getTime() - 60 * 60 * 1000));
  });

  it('el cuerpo es idéntico con y sin cuenta', async () => {
    const con = await preparar({ cuentas: [cuenta] }).servicio.solicitar(
      'a@b.co',
    );
    const sin = await preparar().servicio.solicitar('a@b.co');
    const limite = await preparar({
      cuentas: [cuenta],
      recientes: 3,
    }).servicio.solicitar('a@b.co');
    expect(JSON.stringify(con)).toBe(JSON.stringify(sin));
    expect(JSON.stringify(con)).toBe(JSON.stringify(limite));
  });
});

async function falla(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    return error as ErrorApi;
  }
  throw new Error('Debía fallar');
}

describe('RecuperacionService.verificar', () => {
  it('enlace vigente de cuenta ACTIVO o BLOQUEADO: válido', async () => {
    for (const estado of [EstadoUsuario.ACTIVO, EstadoUsuario.BLOQUEADO]) {
      const { servicio } = preparar({ enlaces: [enlaceDe(estado)] });
      await expect(servicio.verificar('t')).resolves.toEqual({ valido: true });
    }
  });

  it('busca por el SHA-256 del token y compara contra la hora actual', async () => {
    const { servicio, dataSource } = preparar({
      enlaces: [enlaceDe(EstadoUsuario.ACTIVO)],
    });
    await servicio.verificar('token-de-prueba');
    const [sql, parametros] = dataSource.query.mock.calls[0] as [
      string,
      unknown[],
    ];
    expect(sql).toContain('usado = false');
    expect(sql).toContain('fecha_expiracion > $2');
    expect(parametros).toEqual([hashDeToken('token-de-prueba'), AHORA]);
  });

  it('inexistente, usado o vencido (sin filas): ENLACE_INVALIDO', async () => {
    const { servicio } = preparar({ enlaces: [] });
    const error = await falla(servicio.verificar('t'));
    expect(error).toMatchObject({
      estadoHttp: 400,
      codigo: 'ENLACE_INVALIDO',
      message: MENSAJE_ENLACE_INVALIDO,
    });
  });

  it.each([
    ['DESACTIVADO', EstadoUsuario.DESACTIVADO, false],
    ['PENDIENTE_REGISTRO', EstadoUsuario.PENDIENTE_REGISTRO, false],
    ['eliminada', EstadoUsuario.ACTIVO, true],
  ])(
    'cuenta %s tras emitir el enlace: ENLACE_INVALIDO',
    async (_n, estado, eliminado) => {
      const { servicio } = preparar({ enlaces: [enlaceDe(estado, eliminado)] });
      const error = await falla(servicio.verificar('t'));
      expect(error).toMatchObject({ codigo: 'ENLACE_INVALIDO' });
    },
  );
});

describe('RecuperacionService.restablecer', () => {
  it('cambia la contraseña con argon2id, pone intentos a 0 y consume los enlaces', async () => {
    const { servicio, hacen } = preparar({
      enlaces: [enlaceDe(EstadoUsuario.ACTIVO)],
    });
    const r = await servicio.restablecer('t', 'Nueva#Clave9');
    expect(r).toEqual({ mensaje: MENSAJE_RESTABLECIDA });

    const [cambio] = hacen('SET contrasena_hash');
    expect(cambio.sql).toContain('intentos_fallidos = 0');
    const [id, hash] = cambio.parametros as [string, string];
    expect(id).toBe('u-1');
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(hash).not.toContain('Nueva#Clave9');

    const [consumo] = hacen('SET usado = true');
    expect(consumo.sql).not.toContain('usado = false'); // todos los de la cuenta
    expect(consumo.parametros).toEqual(['u-1']);
  });

  it('reactiva una cuenta BLOQUEADO (la misma sentencia pasa BLOQUEADO a ACTIVO)', async () => {
    const { servicio, hacen } = preparar({
      enlaces: [enlaceDe(EstadoUsuario.BLOQUEADO)],
    });
    await servicio.restablecer('t', 'Nueva#Clave9');
    const [cambio] = hacen('SET contrasena_hash');
    expect(cambio.sql).toContain(
      "estado = CASE WHEN estado = 'BLOQUEADO' THEN 'ACTIVO' ELSE estado END",
    );
  });

  it('bloquea la fila del enlace para evitar el doble uso', async () => {
    const { servicio, llamadasTransaccion } = preparar({
      enlaces: [enlaceDe(EstadoUsuario.ACTIVO)],
    });
    await servicio.restablecer('t', 'Nueva#Clave9');
    expect(llamadasTransaccion[0].sql).toContain('FOR UPDATE OF r');
    expect(llamadasTransaccion[0].parametros).toEqual([
      hashDeToken('t'),
      AHORA,
    ]);
  });

  it('enlace inexistente, usado o vencido: ENLACE_INVALIDO y no cambia nada', async () => {
    const { servicio, hacen } = preparar({ enlaces: [] });
    const error = await falla(servicio.restablecer('t', 'Nueva#Clave9'));
    expect(error).toMatchObject({ codigo: 'ENLACE_INVALIDO' });
    expect(hacen('SET contrasena_hash')).toHaveLength(0);
    expect(hacen('SET usado = true')).toHaveLength(0);
  });

  it.each([
    ['DESACTIVADO', EstadoUsuario.DESACTIVADO, false],
    ['PENDIENTE_REGISTRO', EstadoUsuario.PENDIENTE_REGISTRO, false],
    ['eliminada', EstadoUsuario.ACTIVO, true],
  ])(
    'cuenta %s: ENLACE_INVALIDO y no cambia nada',
    async (_n, estado, eliminado) => {
      const { servicio, hacen } = preparar({
        enlaces: [enlaceDe(estado, eliminado)],
      });
      const error = await falla(servicio.restablecer('t', 'Nueva#Clave9'));
      expect(error).toMatchObject({ codigo: 'ENLACE_INVALIDO' });
      expect(hacen('SET contrasena_hash')).toHaveLength(0);
    },
  );
});
