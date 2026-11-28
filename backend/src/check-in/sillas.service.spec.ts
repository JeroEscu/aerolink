import { JwtService } from '@nestjs/jwt';
import { ErrorApi } from '../common/errores/error-api';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { numeroDeEtiqueta } from './dominio/cabina';
import { SillasService } from './sillas.service';
import { TokenCheckinService } from './token-check-in.service';

const RESERVA = '11111111-1111-4111-8111-111111111111';
const CLIENTE = '22222222-2222-4222-8222-222222222222';
const T1 = '33333333-3333-4333-8333-333333333331';
const T2 = '33333333-3333-4333-8333-333333333332';
const SALIDA = new Date('2026-11-29T15:30:00.000Z');
const HORA_MS = 3_600_000;
const ACTUAL = numeroDeEtiqueta(TipoVuelo.NACIONAL, '14C') as number;
const NUEVA = numeroDeEtiqueta(TipoVuelo.NACIONAL, '18D') as number;

interface Opciones {
  estadoReserva?: string;
  estadoVuelo?: string;
  horasAntes?: number;
  usado?: boolean;
  hecho?: boolean;
  /** Silla actual del primer tiquete (número) o `null` si no tiene. */
  silla?: number | null;
  /** Estado de la silla nueva y su clase en la base. */
  nueva?: { estado: 'DISPONIBLE' | 'OCUPADA'; clase?: string } | null;
}

/** Base falsa: responde por el texto de la consulta y deja la bitácora de lo que corrió. */
function preparar(opciones: Opciones = {}) {
  const bitacora: string[] = [];
  const consultas: { sql: string; parametros?: unknown[] }[] = [];
  const ahora = new Date(
    SALIDA.getTime() - (opciones.horasAntes ?? 20) * HORA_MS,
  );
  const estado = {
    silla: opciones.silla === undefined ? ACTUAL : opciones.silla,
    usado: opciones.usado ?? false,
  };
  const nueva =
    opciones.nueva === undefined
      ? { estado: 'DISPONIBLE' as const, clase: 'ECONOMICA' }
      : opciones.nueva;

  const query = jest.fn((sql: string, parametros?: unknown[]) => {
    const texto = sql.replace(/\s+/g, ' ').trim();
    consultas.push({ sql: texto, parametros });
    if (texto.includes('SELECT now() AS ahora')) {
      return Promise.resolve([{ ahora }]);
    }
    if (texto.includes('SELECT codigo_vuelo FROM reserva')) {
      bitacora.push('LEE_VUELO');
      return Promise.resolve([{ codigo_vuelo: 1032 }]);
    }
    if (texto.includes('FROM reserva WHERE id_reserva = $1 FOR UPDATE')) {
      bitacora.push('RESERVA_FOR_UPDATE');
      return Promise.resolve([{ id_reserva: RESERVA }]);
    }
    if (texto.includes('FROM reserva r JOIN vuelo v')) {
      return Promise.resolve([
        {
          id_reserva: RESERVA,
          codigo_reserva: 'R000123',
          estado: opciones.estadoReserva ?? 'PAGADA',
          id_cliente: CLIENTE,
          fecha_pago: new Date('2026-11-20T10:00:00Z'),
          codigo_vuelo: 1032,
          estado_vuelo: opciones.estadoVuelo ?? 'PROGRAMADO',
          tipo: 'NACIONAL',
          salida: SALIDA,
          llegada: new Date(SALIDA.getTime() + HORA_MS),
          duracion_minutos: 60,
          origen: 'Pereira',
          zona_origen: 'America/Bogota',
          destino: 'Bogotá',
          zona_destino: 'America/Bogota',
        },
      ]);
    }
    if (texto.includes('FROM tiquete t JOIN viajero vj')) {
      return Promise.resolve([
        {
          id_tiquete: T1,
          id_viajero: 'v1',
          nombres: 'Camila',
          apellidos: 'Gómez',
          documento: '1088000001',
          clase: 'ECONOMICA',
          id_silla: estado.silla === null ? null : 's-actual',
          numero_silla: estado.silla,
          cambio_silla_usado: estado.usado,
          hecho: opciones.hecho ?? false,
        },
        {
          id_tiquete: T2,
          id_viajero: 'v2',
          nombres: 'Laura',
          apellidos: 'Gómez',
          documento: '1088000002',
          clase: 'ECONOMICA',
          id_silla: 's-laura',
          numero_silla: numeroDeEtiqueta(TipoVuelo.NACIONAL, '22A'),
          cambio_silla_usado: false,
          hecho: false,
        },
      ]);
    }
    if (texto.includes('FROM silla WHERE codigo_vuelo = $1 AND numero')) {
      bitacora.push('SILLAS_FOR_UPDATE');
      const filas = [
        {
          id_silla: 's-actual',
          numero: ACTUAL,
          clase: 'ECONOMICA',
          estado: 'OCUPADA',
        },
      ];
      if (nueva) {
        filas.push({
          id_silla: 's-nueva',
          numero: NUEVA,
          clase: nueva.clase ?? 'ECONOMICA',
          estado: nueva.estado,
        });
      }
      return Promise.resolve(filas);
    }
    if (texto.includes('FROM silla WHERE codigo_vuelo = $1')) {
      return Promise.resolve([
        {
          id_silla: 's-actual',
          numero: ACTUAL,
          clase: 'ECONOMICA',
          estado: 'OCUPADA',
        },
        {
          id_silla: 's-laura',
          numero: numeroDeEtiqueta(TipoVuelo.NACIONAL, '22A'),
          clase: 'ECONOMICA',
          estado: 'OCUPADA',
        },
        {
          id_silla: 's-nueva',
          numero: NUEVA,
          clase: 'ECONOMICA',
          estado: 'DISPONIBLE',
        },
        {
          id_silla: 's-primera',
          numero: 1,
          clase: 'PRIMERA',
          estado: 'DISPONIBLE',
        },
      ]);
    }
    if (texto.startsWith('UPDATE silla')) {
      bitacora.push(
        texto.includes(`'OCUPADA'`) ? 'SILLA_OCUPADA' : 'SILLA_DISPONIBLE',
      );
      return Promise.resolve([[], 1]);
    }
    if (texto.startsWith('UPDATE tiquete')) {
      bitacora.push('TIQUETE_SILLA');
      estado.usado = true;
      return Promise.resolve([[], 1]);
    }
    return Promise.resolve([]);
  });

  const manager = { query };
  const dataSource = {
    manager,
    transaction: jest.fn(
      async (cb: (m: typeof manager) => Promise<unknown>): Promise<unknown> => {
        try {
          const r = await cb(manager);
          bitacora.push('COMMIT');
          return r;
        } catch (e) {
          bitacora.push('ROLLBACK');
          throw e;
        }
      },
    ),
  };
  const disponibilidad = {
    bloquearVueloCompartido: jest.fn(() => {
      bitacora.push('VUELO_FOR_SHARE');
      return Promise.resolve({});
    }),
  };
  const tokens = new TokenCheckinService(
    new JwtService({ secret: 'secreto-unitario' }),
  );
  const servicio = new SillasService(
    dataSource as never,
    disponibilidad as never,
    tokens,
  );
  return { servicio, bitacora, consultas, tokens, dataSource };
}

const tokenCon = (
  tokens: TokenCheckinService,
  ids: string[] = [T1, T2],
  extra: { mod?: 'IDENTIFICADO'; cli?: string } = {},
) =>
  tokens.emitir({
    res: RESERVA,
    mod: extra.mod ?? 'RAPIDO',
    ...(extra.cli ? { cli: extra.cli } : {}),
    tiq: ids.map((id) => ({ id, correo: 'x@correo.co' })),
  });

const fallo = async (promesa: Promise<unknown>): Promise<ErrorApi> => {
  const e = await promesa.then(
    () => null,
    (error: unknown) => error,
  );
  expect(e).toBeInstanceOf(ErrorApi);
  return e as ErrorApi;
};

describe('SillasService.mapa (SL3, SL5)', () => {
  it('arma las 28 filas del nacional con los estados: la tuya, la de Laura ocupada, la primera clase no disponible', async () => {
    const { servicio, tokens } = preparar();
    const m = await servicio.mapa(await tokenCon(tokens), undefined, T1);
    expect(m).toMatchObject({
      tipoVuelo: 'NACIONAL',
      clase: 'ECONOMICA',
      sillaActual: '14C',
      cambioSillaUsado: false,
    });
    expect(m.filas).toHaveLength(28);
    const estadoDe = (etiqueta: string) =>
      m.filas
        .flatMap((f) => f.elementos)
        .find((e) => e.tipo === 'SILLA' && e.etiqueta === etiqueta);
    expect(estadoDe('14C')).toMatchObject({ estado: 'TUYA' });
    expect(estadoDe('22A')).toMatchObject({ estado: 'OCUPADA' });
    expect(estadoDe('18D')).toMatchObject({ estado: 'DISPONIBLE' });
    expect(estadoDe('1A')).toMatchObject({ estado: 'NO_DISPONIBLE' });
    // La fila 1 solo tiene la A: huecos y pasillo sin rótulo.
    expect(m.filas[0].elementos.map((e) => e.tipo)).toEqual([
      'SILLA',
      'HUECO',
      'HUECO',
      'PASILLO',
      'HUECO',
      'HUECO',
      'HUECO',
    ]);
  });

  it('nunca expone ids internos ni números de silla', async () => {
    const { servicio, tokens } = preparar();
    const m = await servicio.mapa(await tokenCon(tokens), undefined, T1);
    const texto = JSON.stringify(m);
    expect(texto).not.toContain('s-actual');
    expect(texto).not.toContain('numero');
    expect(texto).not.toContain('id_silla');
  });

  it('un tiquete que no viene en el token da 404', async () => {
    const { servicio, tokens } = preparar();
    const e = await fallo(
      servicio.mapa(await tokenCon(tokens, [T2]), undefined, T1),
    );
    expect(e).toMatchObject({ estadoHttp: 404, codigo: 'NO_ENCONTRADO' });
  });

  it('sin token, 409 CHECKIN_VENCIDO', async () => {
    const { servicio } = preparar();
    const e = await fallo(servicio.mapa(undefined, undefined, T1));
    expect(e).toMatchObject({ estadoHttp: 409, codigo: 'CHECKIN_VENCIDO' });
  });

  it('con el check-in confirmado: 409 con el motivo de CU-27 exc. 2', async () => {
    const { servicio, tokens } = preparar({ hecho: true });
    const e = await fallo(servicio.mapa(await tokenCon(tokens), undefined, T1));
    expect(e).toMatchObject({
      estadoHttp: 409,
      codigo: 'CHECKIN_NO_DISPONIBLE',
      message:
        'El check-in de este pasajero ya está confirmado; la silla no se puede cambiar.',
    });
  });

  it.each([
    [{ estadoReserva: 'CANCELADA' }, 'Esta compra fue cancelada.'],
    [{ estadoVuelo: 'CANCELADO' }, 'Este vuelo fue cancelado.'],
    [
      { horasAntes: 0.5 },
      'El check-in de este vuelo cerró el 29/11/2026 a las 09:30, hora de Pereira (UTC-5).',
    ],
  ])('CU-27 exc. 4 (%j): 409 con el motivo', async (opciones, mensaje) => {
    const { servicio, tokens } = preparar(opciones);
    const e = await fallo(servicio.mapa(await tokenCon(tokens), undefined, T1));
    expect(e).toMatchObject({
      estadoHttp: 409,
      codigo: 'CHECKIN_NO_DISPONIBLE',
      message: mensaje,
    });
  });

  it('sin silla (no pasó por «Iniciar»): 409 «Inicia el check-in otra vez»', async () => {
    const { servicio, tokens } = preparar({ silla: null });
    const e = await fallo(servicio.mapa(await tokenCon(tokens), undefined, T1));
    expect(e.codigo).toBe('CHECKIN_NO_DISPONIBLE');
  });

  it('un token IDENTIFICADO sin sesión del mismo cliente da 403', async () => {
    const { servicio, tokens } = preparar();
    const token = await tokenCon(tokens, [T1], {
      mod: 'IDENTIFICADO',
      cli: CLIENTE,
    });
    const e = await fallo(servicio.mapa(token, undefined, T1));
    expect(e).toMatchObject({ estadoHttp: 403, codigo: 'PROHIBIDO' });
  });
});

describe('SillasService.cambiar (SL1, SL4, RV11)', () => {
  it('bloquea vuelo (compartido), reserva y las dos sillas, en ese orden, y recién entonces escribe (BD-6)', async () => {
    const { servicio, bitacora, tokens } = preparar();
    const r = await servicio.cambiar(
      await tokenCon(tokens),
      undefined,
      T1,
      '18D',
    );
    expect(bitacora).toEqual([
      'LEE_VUELO',
      'VUELO_FOR_SHARE',
      'RESERVA_FOR_UPDATE',
      'SILLAS_FOR_UPDATE',
      'SILLA_OCUPADA',
      'SILLA_DISPONIBLE',
      'TIQUETE_SILLA',
      'COMMIT',
    ]);
    expect(r.viajero).toMatchObject({ idTiquete: T1, cambioSillaUsado: true });
    await expect(tokens.verificar(r.token)).resolves.toMatchObject({
      res: RESERVA,
    });
  });

  it('las dos sillas se bloquean en una sola sentencia, ordenadas por id', async () => {
    const { servicio, consultas, tokens } = preparar();
    await servicio.cambiar(await tokenCon(tokens), undefined, T1, '18D');
    const bloqueo = consultas.find(
      (c) => c.sql.includes('FOR UPDATE') && c.sql.includes('FROM silla'),
    );
    expect(bloqueo?.sql).toContain('ORDER BY id_silla FOR UPDATE');
    expect(bloqueo?.parametros).toEqual([1032, [ACTUAL, NUEVA]]);
  });

  it('SL1: elegir la silla actual no cambia nada y no gasta el cambio', async () => {
    const { servicio, bitacora, tokens } = preparar();
    const r = await servicio.cambiar(
      await tokenCon(tokens),
      undefined,
      T1,
      '14c',
    );
    expect(r.viajero).toMatchObject({ silla: '14C', cambioSillaUsado: false });
    expect(bitacora).not.toContain('SILLAS_FOR_UPDATE');
    expect(bitacora).not.toContain('SILLA_OCUPADA');
    expect(bitacora).not.toContain('TIQUETE_SILLA');
  });

  it('con el cambio ya usado, otra silla da 409 CAMBIO_SILLA_USADO sin tocar sillas', async () => {
    const { servicio, bitacora, tokens } = preparar({ usado: true });
    const e = await fallo(
      servicio.cambiar(await tokenCon(tokens), undefined, T1, '18D'),
    );
    expect(e).toMatchObject({
      estadoHttp: 409,
      codigo: 'CAMBIO_SILLA_USADO',
      message: 'Ya usaste tu único cambio de silla.',
    });
    expect(bitacora).not.toContain('SILLAS_FOR_UPDATE');
    expect(bitacora).toContain('ROLLBACK');
  });

  it('con el cambio ya usado, elegir la misma silla sigue siendo 200', async () => {
    const { servicio, tokens } = preparar({ usado: true });
    const r = await servicio.cambiar(
      await tokenCon(tokens),
      undefined,
      T1,
      '14C',
    );
    expect(r.viajero.silla).toBe('14C');
  });

  it('silla ya ocupada por otro: 409 SILLA_NO_DISPONIBLE, no escribe y el cambio no se gasta', async () => {
    const { servicio, bitacora, tokens } = preparar({
      nueva: { estado: 'OCUPADA' },
    });
    const e = await fallo(
      servicio.cambiar(await tokenCon(tokens), undefined, T1, '18D'),
    );
    expect(e).toMatchObject({
      estadoHttp: 409,
      codigo: 'SILLA_NO_DISPONIBLE',
      message: 'Otro pasajero tomó esa silla. Elige otra.',
    });
    expect(bitacora).not.toContain('SILLA_OCUPADA');
    expect(bitacora).not.toContain('TIQUETE_SILLA');
    expect(bitacora.at(-1)).toBe('ROLLBACK');
  });

  it.each([
    ['1B', 'Esa silla no existe en este vuelo.'],
    ['30A', 'Esa silla no existe en este vuelo.'],
  ])('la etiqueta %s no existe: 400', async (etiqueta, mensaje) => {
    const { servicio, tokens } = preparar();
    const e = await fallo(
      servicio.cambiar(await tokenCon(tokens), undefined, T1, etiqueta),
    );
    expect(e).toMatchObject({
      estadoHttp: 400,
      codigo: 'VALIDACION',
      message: mensaje,
    });
  });

  it('una silla de otra clase: 400', async () => {
    const { servicio, tokens } = preparar({
      nueva: { estado: 'DISPONIBLE', clase: 'PRIMERA' },
    });
    const e = await fallo(
      servicio.cambiar(await tokenCon(tokens), undefined, T1, '18D'),
    );
    expect(e).toMatchObject({
      estadoHttp: 400,
      message: 'Esa silla no es de tu clase.',
    });
  });

  it('con el check-in confirmado: 409 CHECKIN_NO_DISPONIBLE', async () => {
    const { servicio, tokens } = preparar({ hecho: true });
    const e = await fallo(
      servicio.cambiar(await tokenCon(tokens), undefined, T1, '18D'),
    );
    expect(e.codigo).toBe('CHECKIN_NO_DISPONIBLE');
    expect(e.message).toContain('ya está confirmado');
  });

  it('RV11: con la ventana cerrada entre el paso 1 y el cambio, 409 con la hora de cierre', async () => {
    const { servicio, tokens } = preparar({ horasAntes: 0.5 });
    const e = await fallo(
      servicio.cambiar(await tokenCon(tokens), undefined, T1, '18D'),
    );
    expect(e.codigo).toBe('CHECKIN_NO_DISPONIBLE');
    expect(e.message).toContain('cerró el 29/11/2026');
  });

  it('un tiquete fuera del token: 404 sin abrir transacción', async () => {
    const { servicio, tokens, dataSource } = preparar();
    const e = await fallo(
      servicio.cambiar(await tokenCon(tokens, [T2]), undefined, T1, '18D'),
    );
    expect(e.estadoHttp).toBe(404);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });
});
