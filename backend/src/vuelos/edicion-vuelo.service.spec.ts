import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { ErrorApi } from '../common/errores/error-api';
import { NoticiasService } from '../noticias/noticias.service';
import { DisponibilidadService } from './disponibilidad.service';
import { EditarVueloDto } from './dto/editar-vuelo.dto';
import { EdicionVueloService } from './edicion-vuelo.service';

// 2026-06-01 12:00 en Bogotá = 17:00 UTC.
const AHORA = new Date('2026-06-01T17:00:00Z');
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(8),
]);
const CLAVE_NUEVA = 'vuelos/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png';
const CLAVE_VIEJA = 'vuelos/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.png';

const fila = (extra: Record<string, unknown> = {}) => ({
  codigo_vuelo: 1011,
  tipo: 'NACIONAL',
  estado: 'PROGRAMADO',
  salida: new Date('2026-06-10T15:00:00Z'),
  duracion_minutos: 45,
  costo_economica: '210000.00',
  costo_primera: '480000.00',
  imagen: null,
  version: 3,
  id_origen: 'o',
  origen: 'Pereira',
  zona_origen: 'America/Bogota',
  id_destino: 'd',
  destino: 'Bogotá',
  zona_destino: 'America/Bogota',
  ...extra,
});

function crear(
  opciones: {
    fila?: Record<string, unknown>;
    ventas?: boolean;
    falloUpdate?: Error;
    choque?: unknown[];
  } = {},
) {
  const consultas: [string, unknown[]][] = [];
  const query = jest.fn((sql: string, parametros: unknown[] = []) => {
    consultas.push([sql, parametros]);
    if (sql.includes('JOIN ciudad')) {
      return Promise.resolve([fila(opciones.fila)]);
    }
    if (sql.includes('make_interval')) {
      return Promise.resolve(opciones.choque ?? []);
    }
    if (sql.includes('UPDATE vuelo') && opciones.falloUpdate) {
      return Promise.reject(opciones.falloUpdate);
    }
    return Promise.resolve([]);
  });
  const manager = { query };
  const dataSource = {
    manager,
    transaction: jest.fn((fn: (m: unknown) => Promise<unknown>) => fn(manager)),
  };
  const disponibilidad = {
    tieneVentas: jest.fn(() => Promise.resolve(opciones.ventas ?? false)),
    bloquearVuelo: jest.fn(() => Promise.resolve()),
  };
  const almacenamiento = {
    validarImagenSubida: jest.fn(),
    guardarImagenVuelo: jest.fn(() => Promise.resolve({ clave: CLAVE_NUEVA })),
    borrarImagenVuelo: jest.fn(() => Promise.resolve()),
    urlImagenVuelo: jest.fn((c: string | null) => `url:${c ?? 'defecto'}`),
    urlImagenCiudad: jest.fn((n: string) => `ciudad:${n}`),
  };
  const noticias = { actualizarVuelo: jest.fn(() => Promise.resolve()) };
  const servicio = new EdicionVueloService(
    dataSource as unknown as DataSource,
    disponibilidad as unknown as DisponibilidadService,
    almacenamiento as unknown as AlmacenamientoService,
    noticias as unknown as NoticiasService,
  );
  return {
    servicio,
    dataSource,
    disponibilidad,
    almacenamiento,
    noticias,
    consultas,
  };
}

const dto = (extra: Partial<EditarVueloDto> = {}): EditarVueloDto => ({
  version: '3',
  ...extra,
});
const IMAGEN = { buffer: PNG, size: PNG.length };

async function errorDe(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    return error as ErrorApi;
  }
  throw new Error('Se esperaba un error');
}
const campos = (e: ErrorApi) => (e.errores ?? []).map((x) => x.campo).sort();
const update = (c: [string, unknown[]][]) =>
  c.find(([sql]) => sql.includes('UPDATE vuelo'));

describe('EdicionVueloService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  describe('obtener', () => {
    it('devuelve fecha y hora del origen, el estado efectivo y el modo', async () => {
      const { servicio } = crear();
      const r = await servicio.obtener(1011, AHORA);
      expect(r).toMatchObject({
        codigo: 1011,
        estado: 'PROGRAMADO',
        fecha: '2026-06-10',
        hora: '10:00',
        modo: 'DATOS',
        tieneImagen: false,
        version: 3,
        costoEconomica: 210000,
        imagenUrl: 'url:defecto',
        imagenPredeterminadaUrl: 'ciudad:Bogotá',
      });
    });

    it('con ventas el modo es CON_VENTAS; con salida pasada, LECTURA y sin consultar ventas', async () => {
      const conVentas = crear({ ventas: true });
      expect((await conVentas.servicio.obtener(1011, AHORA)).modo).toBe(
        'CON_VENTAS',
      );
      const pasado = crear({
        fila: { salida: new Date('2026-05-01T15:00:00Z') },
      });
      const r = await pasado.servicio.obtener(1011, AHORA);
      expect(r).toMatchObject({ estado: 'REALIZADO', modo: 'LECTURA' });
      expect(pasado.disponibilidad.tieneVentas).not.toHaveBeenCalled();
    });
  });

  describe('orden de las comprobaciones', () => {
    it('versión distinta gana a todo lo demás', async () => {
      const { servicio, almacenamiento } = crear({
        fila: { estado: 'CANCELADO' },
        ventas: true,
      });
      const e = await errorDe(
        servicio.editar(
          1011,
          dto({ version: '2', costoEconomica: '1000' }),
          IMAGEN,
          AHORA,
        ),
      );
      expect(e.estadoHttp).toBe(409);
      expect(e.codigo).toBe('VUELO_MODIFICADO');
      expect(almacenamiento.guardarImagenVuelo).not.toHaveBeenCalled();
    });

    it('un vuelo no PROGRAMADO o con salida pasada es VUELO_NO_EDITABLE', async () => {
      for (const extra of [
        { estado: 'CANCELADO' },
        { estado: 'REALIZADO' },
        { salida: new Date('2026-05-01T15:00:00Z') },
      ]) {
        const { servicio } = crear({ fila: extra, ventas: true });
        const e = await errorDe(
          servicio.editar(
            1011,
            dto({ costoEconomica: '300000' }),
            undefined,
            AHORA,
          ),
        );
        expect(e.codigo).toBe('VUELO_NO_EDITABLE');
      }
    });

    it('con ventas, cambiar datos es VUELO_CON_VENTAS antes de validar la salida', async () => {
      const { servicio, dataSource } = crear({ ventas: true });
      // Salida a menos de 3 h: la anticipación no se llega a evaluar.
      const e = await errorDe(
        servicio.editar(
          1011,
          dto({ fecha: '2026-06-01', hora: '13:00' }),
          undefined,
          AHORA,
        ),
      );
      expect(e.codigo).toBe('VUELO_CON_VENTAS');
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('con ventas, cualquier cambio (costos o imagen) es VUELO_CON_VENTAS con el texto nuevo y no escribe', async () => {
      for (const [cuerpo, imagen] of [
        [{ costoEconomica: '220000' }, undefined],
        [{ costoPrimera: '500000' }, undefined],
        [{ fecha: '2026-06-12', hora: '11:00' }, undefined],
        [{}, IMAGEN],
        [{ quitarImagen: 'true' }, undefined],
      ] as const) {
        const { servicio, dataSource, almacenamiento } = crear({
          ventas: true,
          fila: { imagen: CLAVE_VIEJA },
        });
        const e = await errorDe(
          servicio.editar(1011, dto({ ...cuerpo }), imagen, AHORA),
        );
        expect(e.estadoHttp).toBe(409);
        expect(e.codigo).toBe('VUELO_CON_VENTAS');
        expect(e.message).toBe(
          'Este vuelo tiene ventas o reservas vigentes: ya no se puede editar.',
        );
        expect(dataSource.transaction).not.toHaveBeenCalled();
        expect(almacenamiento.guardarImagenVuelo).not.toHaveBeenCalled();
      }
    });

    it('con ventas, un cuerpo sin cambios responde 200 sin escribir', async () => {
      const { servicio, dataSource } = crear({ ventas: true });
      const r = await servicio.editar(
        1011,
        dto({ costoEconomica: '210000' }),
        undefined,
        AHORA,
      );
      expect(r.version).toBe(3);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('una venta entre la lectura previa y el bloqueo da VUELO_CON_VENTAS dentro de la transacción', async () => {
      const { servicio, disponibilidad, almacenamiento } = crear();
      disponibilidad.tieneVentas
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      const e = await errorDe(
        servicio.editar(
          1011,
          dto({ costoEconomica: '220000' }),
          undefined,
          AHORA,
        ),
      );
      expect(e.codigo).toBe('VUELO_CON_VENTAS');
      expect(disponibilidad.tieneVentas).toHaveBeenCalledTimes(2);
      expect(almacenamiento.guardarImagenVuelo).not.toHaveBeenCalled();
    });

    it('la anticipación del tipo del vuelo se valida sobre la salida nueva', async () => {
      const { servicio } = crear();
      const e = await errorDe(
        servicio.editar(
          1011,
          dto({ fecha: '2026-06-01', hora: '14:00' }),
          undefined,
          AHORA,
        ),
      );
      expect(e.estadoHttp).toBe(400);
      expect(campos(e)).toEqual(['fecha', 'hora']);
    });

    it('si la salida no cambia no se revalida la anticipación', async () => {
      const { servicio } = crear({
        fila: { salida: new Date('2026-06-01T18:00:00Z') },
      });
      // 13:00 Bogotá = la misma salida, a 1 h de AHORA.
      const r = await servicio.editar(
        1011,
        dto({ fecha: '2026-06-01', hora: '13:00', costoPrimera: '500000' }),
        undefined,
        AHORA,
      );
      expect(r.version).toBe(4);
    });

    it('un choque con otro vuelo excluye al propio y devuelve 409 CONFLICTO', async () => {
      const { servicio, consultas } = crear({
        choque: [
          { codigo_vuelo: 1010, salida: new Date('2026-06-12T15:10:00Z') },
        ],
      });
      const e = await errorDe(
        servicio.editar(
          1011,
          dto({ fecha: '2026-06-12', hora: '10:00' }),
          undefined,
          AHORA,
        ),
      );
      expect(e.codigo).toBe('CONFLICTO');
      const choque = consultas.find(([sql]) => sql.includes('make_interval'));
      expect(choque?.[1][4]).toBe(1011);
      expect(update(consultas)).toBeUndefined();
    });
  });

  describe('validación de campos', () => {
    it('acumula todos los errores a la vez y no escribe', async () => {
      const { servicio, dataSource, almacenamiento } = crear();
      almacenamiento.validarImagenSubida.mockImplementation(() => {
        throw new ErrorApi(400, 'ARCHIVO_INVALIDO', 'Imagen no válida.');
      });
      const e = await errorDe(
        servicio.editar(
          1011,
          dto({
            version: 'x',
            fecha: '2026-06-12',
            costoEconomica: '0',
            costoPrimera: '1.5',
          }),
          IMAGEN,
          AHORA,
        ),
      );
      expect(campos(e)).toEqual([
        'costoEconomica',
        'costoPrimera',
        'hora',
        'imagen',
        'version',
      ]);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('la primera menor que la económica se valida con el valor final de las dos', async () => {
      const { servicio } = crear();
      const e = await errorDe(
        servicio.editar(
          1011,
          dto({ costoEconomica: '500000' }),
          undefined,
          AHORA,
        ),
      );
      expect(campos(e)).toEqual(['costoPrimera']);
    });

    it('imagen nueva y quitarImagen a la vez es error en imagen', async () => {
      const { servicio } = crear();
      const e = await errorDe(
        servicio.editar(1011, dto({ quitarImagen: 'true' }), IMAGEN, AHORA),
      );
      expect(campos(e)).toEqual(['imagen']);
    });
  });

  describe('sin cambios', () => {
    it('devuelve 200 con antes igual a ahora, sin transacción ni versión nueva', async () => {
      const { servicio, dataSource, noticias } = crear();
      const r = await servicio.editar(
        1011,
        dto({
          fecha: '2026-06-10',
          hora: '10:00',
          costoEconomica: '210000',
          costoPrimera: '480000',
        }),
        undefined,
        AHORA,
      );
      expect(r.version).toBe(3);
      expect(r.antes).toEqual(r.ahora);
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(noticias.actualizarVuelo).not.toHaveBeenCalled();
    });
  });

  describe('noticia', () => {
    it('se actualiza si cambian la salida o el costo económico, no si cambia la primera', async () => {
      const salida = crear();
      await salida.servicio.editar(
        1011,
        dto({ fecha: '2026-06-12', hora: '11:00' }),
        undefined,
        AHORA,
      );
      expect(salida.noticias.actualizarVuelo).toHaveBeenCalledTimes(1);

      const economica = crear();
      await economica.servicio.editar(
        1011,
        dto({ costoEconomica: '220000' }),
        undefined,
        AHORA,
      );
      expect(economica.noticias.actualizarVuelo).toHaveBeenCalledTimes(1);

      const otros = crear();
      await otros.servicio.editar(
        1011,
        dto({ costoPrimera: '500000' }),
        undefined,
        AHORA,
      );
      expect(otros.noticias.actualizarVuelo).not.toHaveBeenCalled();
    });

    it('al cambiar la salida recalcula la llegada con la duración guardada', async () => {
      const { servicio, consultas } = crear();
      const r = await servicio.editar(
        1011,
        dto({ fecha: '2026-06-12', hora: '11:00' }),
        undefined,
        AHORA,
      );
      expect(r.duracionMinutos).toBe(45);
      expect(r.ahora.salida.hora).toBe('11:00');
      expect(r.ahora.llegada.hora).toBe('11:45');
      const [sql] = update(consultas) ?? [''];
      expect(sql).toContain('llegada = $3');
      expect(sql).toContain('version = version + 1');
    });
  });

  describe('imagen', () => {
    it('sube fuera de la transacción y borra la anterior solo tras confirmar', async () => {
      const { servicio, almacenamiento, dataSource } = crear({
        fila: { imagen: CLAVE_VIEJA },
      });
      let borradaAntes = false;
      dataSource.transaction.mockImplementationOnce(async (fn) => {
        borradaAntes = almacenamiento.borrarImagenVuelo.mock.calls.length > 0;
        return fn(dataSource.manager);
      });
      const r = await servicio.editar(1011, dto(), IMAGEN, AHORA);
      expect(borradaAntes).toBe(false);
      expect(almacenamiento.borrarImagenVuelo).toHaveBeenCalledWith(
        CLAVE_VIEJA,
      );
      expect(r.antes.imagenUrl).toBe(`url:${CLAVE_VIEJA}`);
      expect(r.ahora.imagenUrl).toBe(`url:${CLAVE_NUEVA}`);
      expect(r.imagenOmitida).toBe(false);
    });

    it('quitarImagen deja NULL y borra la anterior', async () => {
      const { servicio, almacenamiento, consultas } = crear({
        fila: { imagen: CLAVE_VIEJA },
      });
      const r = await servicio.editar(
        1011,
        dto({ quitarImagen: 'true' }),
        undefined,
        AHORA,
      );
      expect(r.ahora.imagenUrl).toBe('url:defecto');
      expect(almacenamiento.borrarImagenVuelo).toHaveBeenCalledWith(
        CLAVE_VIEJA,
      );
      expect(update(consultas)?.[1]).toEqual([null, 1011]);
    });

    it('si la transacción falla borra la imagen nueva y no la anterior', async () => {
      const { servicio, almacenamiento } = crear({
        fila: { imagen: CLAVE_VIEJA },
        falloUpdate: new Error('base caída'),
      });
      await expect(servicio.editar(1011, dto(), IMAGEN, AHORA)).rejects.toThrow(
        'base caída',
      );
      expect(almacenamiento.borrarImagenVuelo).toHaveBeenCalledTimes(1);
      expect(almacenamiento.borrarImagenVuelo).toHaveBeenCalledWith(
        CLAVE_NUEVA,
      );
    });

    it('si falla la subida y hay otros cambios guarda esos y marca imagenOmitida', async () => {
      const { servicio, almacenamiento } = crear();
      almacenamiento.guardarImagenVuelo.mockRejectedValue(new Error('red'));
      const r = await servicio.editar(
        1011,
        dto({ costoPrimera: '500000' }),
        IMAGEN,
        AHORA,
      );
      expect(r).toMatchObject({ imagenOmitida: true, version: 4 });
      expect(r.ahora.costoPrimera).toBe(500000);
      expect(r.ahora.imagenUrl).toBe('url:defecto');
    });

    it('si falla la subida y era el único cambio no escribe nada', async () => {
      const { servicio, almacenamiento, dataSource } = crear();
      almacenamiento.guardarImagenVuelo.mockRejectedValue(new Error('red'));
      const r = await servicio.editar(1011, dto(), IMAGEN, AHORA);
      expect(r).toMatchObject({ imagenOmitida: true, version: 3 });
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('un fallo al borrar la anterior solo se registra', async () => {
      const { servicio, almacenamiento } = crear({
        fila: { imagen: CLAVE_VIEJA },
      });
      almacenamiento.borrarImagenVuelo.mockRejectedValue(new Error('red'));
      const r = await servicio.editar(1011, dto(), IMAGEN, AHORA);
      expect(r.version).toBe(4);
    });
  });
});
