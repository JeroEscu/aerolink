import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { ErrorApi } from '../common/errores/error-api';
import { NoticiasService } from '../noticias/noticias.service';
import { DisponibilidadService } from './disponibilidad.service';
import {
  MENSAJE_NO_CREAR,
  MENSAJE_NO_DESACTIVAR,
  MENSAJE_PROMOCION_NO_ENCONTRADA,
  MENSAJE_YA_DESACTIVADA,
  PromocionesService,
} from './promociones.service';

const AHORA = new Date('2026-06-01T17:00:00Z');
const SALIDA = new Date('2026-06-10T15:00:00Z');
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

interface Opciones {
  estado: EstadoVuelo;
  salida: Date;
  /** Filas de `promocion` (GET) o `{ activa }` (desactivar). */
  promociones: unknown[];
  cupos: { ECONOMICA: number; PRIMERA: number };
  hayIgualOMayor: boolean;
  promocion: number | null;
}

function crear(parcial: Partial<Opciones> = {}) {
  const o: Opciones = {
    estado: EstadoVuelo.PROGRAMADO,
    salida: SALIDA,
    promociones: [],
    cupos: { ECONOMICA: 150, PRIMERA: 20 },
    hayIgualOMayor: false,
    promocion: 25,
    ...parcial,
  };
  const orden: string[] = [];
  const query = jest.fn((sql: string) => {
    orden.push(sql.trim().split(/\s+/).slice(0, 2).join(' '));
    if (sql.includes('FROM vuelo v')) {
      return Promise.resolve([
        {
          codigo_vuelo: 1009,
          tipo: 'INTERNACIONAL',
          estado: o.estado,
          salida: o.salida,
          costo_economica: '210000.00',
          costo_primera: '480000.00',
          origen: 'Bogotá',
          zona_origen: 'America/Bogota',
          destino: 'Miami',
          promocion: o.promocion,
          precio_economica: '157500',
          precio_primera: '360000',
        },
      ]);
    }
    if (sql.includes('SELECT EXISTS')) {
      return Promise.resolve([{ existe: o.hayIgualOMayor }]);
    }
    if (sql.includes('INSERT INTO promocion')) {
      return Promise.resolve([{ id_promocion: ID }]);
    }
    if (sql.includes('FROM promocion')) {
      return Promise.resolve(o.promociones);
    }
    return Promise.resolve([]);
  });
  const manager = { query };
  const dataSource = {
    manager,
    transaction: jest.fn(async (fn: (m: unknown) => Promise<unknown>) => {
      orden.push('BEGIN');
      const r = await fn(manager);
      orden.push('COMMIT');
      return r;
    }),
  };
  const disponibilidad = {
    bloquearVuelo: jest.fn(() =>
      Promise.resolve({
        codigoVuelo: 1009,
        tipo: TipoVuelo.INTERNACIONAL,
        estado: o.estado,
        salida: o.salida,
        version: 3,
      }),
    ),
    cuposDisponibles: jest.fn(() => Promise.resolve(o.cupos)),
  };
  const noticias = {
    publicarPromocion: jest.fn(() => {
      orden.push('publicarPromocion');
      return Promise.resolve();
    }),
    notificarPromocion: jest.fn(() => {
      orden.push('notificarPromocion');
      return Promise.resolve();
    }),
  };
  const servicio = new PromocionesService(
    dataSource as unknown as DataSource,
    disponibilidad as unknown as DisponibilidadService,
    noticias as unknown as NoticiasService,
  );
  return { servicio, query, disponibilidad, noticias, orden };
}

async function errorDe(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    return error as ErrorApi;
  }
  throw new Error('Se esperaba un error');
}

const sqls = (query: jest.Mock) =>
  query.mock.calls.map(([s]) => s as string).join('\n');

describe('PromocionesService.crear', () => {
  it('guarda la promoción y su noticia, devuelve el precio vigente y no toca el vuelo', async () => {
    const { servicio, query, noticias } = crear();
    const r = await servicio.crear(1009, 25, AHORA);
    expect(r).toMatchObject({
      id: ID,
      codigo: 1009,
      origen: 'Bogotá',
      destino: 'Miami',
      porcentaje: 25,
      costoEconomica: 210000,
      costoPrimera: 480000,
      precio: { porcentaje: 25, ECONOMICA: 157500, PRIMERA: 360000 },
      aplica: true,
    });
    expect(noticias.publicarPromocion).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        idPromocion: ID,
        codigoVuelo: 1009,
        porcentaje: 25,
      }),
    );
    const sql = sqls(query);
    expect(sql).toContain('INSERT INTO promocion');
    expect(sql).not.toContain('UPDATE vuelo');
    expect(sql).not.toContain('version');
  });

  it('el correo sale después de confirmar la transacción', async () => {
    const { servicio, orden } = crear();
    await servicio.crear(1009, 25, AHORA);
    expect(orden.indexOf('COMMIT')).toBeGreaterThan(
      orden.indexOf('publicarPromocion'),
    );
    expect(orden.indexOf('notificarPromocion')).toBeGreaterThan(
      orden.indexOf('COMMIT'),
    );
  });

  it('si el correo falla, la promoción queda creada y no se propaga', async () => {
    const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const { servicio, noticias } = crear();
    noticias.notificarPromocion.mockRejectedValue(new Error('boom'));
    await expect(servicio.crear(1009, 25, AHORA)).resolves.toMatchObject({
      id: ID,
    });
    expect(logError).toHaveBeenCalled();
    jest.restoreAllMocks();
  });

  it('aplica es false si ya había una activa de porcentaje igual o mayor', async () => {
    const { servicio } = crear({ hayIgualOMayor: true });
    expect((await servicio.crear(1009, 10, AHORA)).aplica).toBe(false);
  });

  it.each([EstadoVuelo.CANCELADO, EstadoVuelo.REALIZADO])(
    'un vuelo %s da 409 VUELO_NO_EDITABLE sin crear nada ni avisar',
    async (estado) => {
      const { servicio, query, noticias } = crear({ estado });
      const error = await errorDe(servicio.crear(1009, 25, AHORA));
      expect(error.estadoHttp).toBe(409);
      expect(error.codigo).toBe('VUELO_NO_EDITABLE');
      expect(error.message).toBe(MENSAJE_NO_CREAR);
      expect(sqls(query)).not.toContain('INSERT');
      expect(noticias.publicarPromocion).not.toHaveBeenCalled();
      expect(noticias.notificarPromocion).not.toHaveBeenCalled();
    },
  );

  it('un PROGRAMADO con salida pasada da 409', async () => {
    const { servicio } = crear({ salida: new Date('2026-06-01T16:00:00Z') });
    const error = await errorDe(servicio.crear(1009, 25, AHORA));
    expect(error.estadoHttp).toBe(409);
  });

  it('un vuelo inexistente da 404 (el bloqueo lo lanza) sin avisar', async () => {
    const { servicio, disponibilidad, noticias } = crear();
    disponibilidad.bloquearVuelo.mockRejectedValue(
      new ErrorApi(404, 'NO_ENCONTRADO', 'No encontramos ese vuelo.'),
    );
    const error = await errorDe(servicio.crear(1, 25, AHORA));
    expect(error.estadoHttp).toBe(404);
    expect(noticias.notificarPromocion).not.toHaveBeenCalled();
  });
});

describe('PromocionesService.desactivar', () => {
  it('desactiva, devuelve el precio vigente y no crea noticia ni correo ni toca el vuelo', async () => {
    const { servicio, query, noticias } = crear({
      promociones: [{ activa: true }],
      promocion: null,
    });
    const r = await servicio.desactivar(1009, ID, AHORA);
    expect(r).toMatchObject({ id: ID, codigo: 1009 });
    expect(r.precio.porcentaje).toBeNull();
    const sql = sqls(query);
    expect(sql).toContain('UPDATE promocion SET activa = false');
    expect(sql).not.toContain('UPDATE vuelo');
    expect(noticias.publicarPromocion).not.toHaveBeenCalled();
    expect(noticias.notificarPromocion).not.toHaveBeenCalled();
  });

  it('una promoción que no es de ese vuelo (o un id que no es UUID) da 404', async () => {
    const { servicio } = crear({ promociones: [] });
    for (const id of [ID, 'no-es-uuid']) {
      const error = await errorDe(servicio.desactivar(1009, id, AHORA));
      expect(error.estadoHttp).toBe(404);
      expect(error.message).toBe(MENSAJE_PROMOCION_NO_ENCONTRADA);
    }
  });

  it('un id que no es UUID no llega a la base', async () => {
    const { servicio, query } = crear();
    await errorDe(servicio.desactivar(1009, "x'; DROP TABLE promocion", AHORA));
    expect(sqls(query)).not.toContain('FROM promocion');
  });

  it('orden de errores: vuelo 404, promoción 404, vuelo no PROGRAMADO 409 y ya desactivada 409', async () => {
    const sinVuelo = crear();
    sinVuelo.disponibilidad.bloquearVuelo.mockRejectedValue(
      new ErrorApi(404, 'NO_ENCONTRADO', 'No encontramos ese vuelo.'),
    );
    expect(
      (await errorDe(sinVuelo.servicio.desactivar(1, 'x', AHORA))).message,
    ).toBe('No encontramos ese vuelo.');

    // Vuelo cancelado y promoción inexistente: gana el 404 de la promoción.
    const cancelado = crear({ estado: EstadoVuelo.CANCELADO, promociones: [] });
    expect(
      (await errorDe(cancelado.servicio.desactivar(1009, ID, AHORA))).message,
    ).toBe(MENSAJE_PROMOCION_NO_ENCONTRADA);

    // Vuelo cancelado y promoción ya desactivada: gana el estado del vuelo.
    const ambos = crear({
      estado: EstadoVuelo.CANCELADO,
      promociones: [{ activa: false }],
    });
    const e1 = await errorDe(ambos.servicio.desactivar(1009, ID, AHORA));
    expect(e1.codigo).toBe('VUELO_NO_EDITABLE');
    expect(e1.message).toBe(MENSAJE_NO_DESACTIVAR);

    const ya = crear({ promociones: [{ activa: false }] });
    const e2 = await errorDe(ya.servicio.desactivar(1009, ID, AHORA));
    expect(e2.estadoHttp).toBe(409);
    expect(e2.codigo).toBe('PROMOCION_DESACTIVADA');
    expect(e2.message).toBe(MENSAJE_YA_DESACTIVADA);
    expect(sqls(ya.query)).not.toContain('UPDATE promocion');
  });

  it('un PROGRAMADO con salida pasada da 409 VUELO_NO_EDITABLE (Pregunta 5)', async () => {
    const { servicio, query } = crear({
      salida: new Date('2026-06-01T16:00:00Z'),
      promociones: [{ activa: true }],
    });
    const error = await errorDe(servicio.desactivar(1009, ID, AHORA));
    expect(error.codigo).toBe('VUELO_NO_EDITABLE');
    expect(sqls(query)).not.toContain('UPDATE promocion');
  });
});

describe('PromocionesService.obtener', () => {
  const fila = (
    id: string,
    porcentaje: number,
    activa: boolean,
    fecha: string,
  ) => ({
    id_promocion: id,
    porcentaje_descuento: porcentaje,
    activa,
    fecha_creacion: new Date(fecha),
  });

  it('ordena activas por porcentaje y luego desactivadas, con el efecto de cada una (criterio 8)', async () => {
    const { servicio } = crear({
      promociones: [
        fila('d1', 15, false, '2026-05-20T16:30:00Z'),
        fila('a5', 5, true, '2026-05-18T21:05:00Z'),
        fila('d2', 30, false, '2026-05-25T16:30:00Z'),
        fila('a10', 10, true, '2026-05-22T14:40:00Z'),
      ],
      promocion: 10,
    });
    const r = await servicio.obtener(1009, AHORA);
    expect(r.estado).toBe('PROGRAMADO');
    expect(r.agotado).toBe(false);
    expect(r.precio).toEqual({
      porcentaje: 10,
      ECONOMICA: 157500,
      PRIMERA: 360000,
    });
    expect(r.promociones.map((p) => [p.id, p.efecto, p.fechaCreacion])).toEqual(
      [
        ['a10', 'APLICA', '22/05/2026 09:40'],
        ['a5', 'SIN_EFECTO', '18/05/2026 16:05'],
        ['d2', 'DESACTIVADA', '25/05/2026 11:30'],
        ['d1', 'DESACTIVADA', '20/05/2026 11:30'],
      ],
    );
  });

  it('con empate de porcentaje aplica la más antigua', async () => {
    const { servicio } = crear({
      promociones: [
        fila('nueva', 20, true, '2026-05-22T00:00:00Z'),
        fila('vieja', 20, true, '2026-05-20T00:00:00Z'),
      ],
    });
    const r = await servicio.obtener(1009, AHORA);
    expect(r.promociones.map((p) => [p.id, p.efecto])).toEqual([
      ['vieja', 'APLICA'],
      ['nueva', 'SIN_EFECTO'],
    ]);
  });

  it('agotado cuando las dos clases no tienen cupo', async () => {
    const { servicio } = crear({ cupos: { ECONOMICA: 0, PRIMERA: 0 } });
    expect((await servicio.obtener(1009, AHORA)).agotado).toBe(true);
    const una = crear({ cupos: { ECONOMICA: 0, PRIMERA: 2 } });
    expect((await una.servicio.obtener(1009, AHORA)).agotado).toBe(false);
  });

  it('un vuelo no PROGRAMADO es de solo lectura: sin precio ni agotado y activas sin efecto (Pregunta 3)', async () => {
    const { servicio, disponibilidad } = crear({
      estado: EstadoVuelo.CANCELADO,
      promociones: [
        fila('a', 10, true, '2026-05-20T00:00:00Z'),
        fila('d', 20, false, '2026-05-19T00:00:00Z'),
      ],
    });
    const r = await servicio.obtener(1009, AHORA);
    expect(r.estado).toBe('CANCELADO');
    expect(r.precio).toBeNull();
    expect(r.agotado).toBe(false);
    expect(r.promociones.map((p) => p.efecto)).toEqual([
      'VUELO_NO_PROGRAMADO',
      'DESACTIVADA',
    ]);
    expect(disponibilidad.cuposDisponibles).not.toHaveBeenCalled();
  });

  it('un PROGRAMADO con salida pasada se trata como REALIZADO', async () => {
    const { servicio } = crear({
      salida: new Date('2026-06-01T16:00:00Z'),
      promociones: [fila('a', 10, true, '2026-05-20T00:00:00Z')],
    });
    const r = await servicio.obtener(1009, AHORA);
    expect(r.estado).toBe('REALIZADO');
    expect(r.precio).toBeNull();
    expect(r.promociones[0].efecto).toBe('VUELO_NO_PROGRAMADO');
  });
});
