import { DataSource } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { ErrorApi } from '../common/errores/error-api';
import { DisponibilidadService } from './disponibilidad.service';
import { cuposClaseSql } from './dominio/cupos';
import { precioVueloSql } from './dominio/precio';
import { VuelosPublicoService } from './vuelos-publico.service';

function crear(
  query: jest.Mock = jest.fn(),
  cupos = { ECONOMICA: 150, PRIMERA: 20 },
) {
  return {
    query,
    servicio: new VuelosPublicoService(
      { query } as unknown as DataSource,
      {
        cuposDeVuelos: () => Promise.resolve(new Map([[1009, cupos]])),
        cuposDisponibles: () => Promise.resolve(cupos),
      } as unknown as DisponibilidadService,
      {
        urlImagenVuelo: (c: string | null) => `url:${c ?? 'defecto'}`,
      } as unknown as AlmacenamientoService,
    ),
  };
}

const fila = (extra: Record<string, unknown> = {}) => ({
  codigo_vuelo: 1009,
  tipo: 'INTERNACIONAL',
  estado: EstadoVuelo.PROGRAMADO,
  salida: new Date('2026-11-18T11:40:00Z'),
  llegada: new Date('2026-11-18T15:40:00Z'),
  duracion_minutos: 240,
  costo_economica: '210000.00',
  costo_primera: '480000.00',
  imagen: null,
  origen: 'Bogotá',
  zona_origen: 'America/Bogota',
  destino: 'Miami',
  zona_destino: 'America/New_York',
  visible: true,
  pasado: false,
  promocion: 25,
  precio_economica: '157500',
  precio_primera: '360000',
  ...extra,
});

describe('VuelosPublicoService', () => {
  it.each(['abc', '1.5', '-1', '1234567890', '', '10; DROP'])(
    'B6.6: el código %p da 404 sin consultar la base',
    async (codigo) => {
      const { servicio, query } = crear();
      const error = await servicio.ficha(codigo).catch((e: ErrorApi) => e);
      expect((error as ErrorApi).estadoHttp).toBe(404);
      expect(query).not.toHaveBeenCalled();
    },
  );

  it('B6.6: un código que no existe da 404', async () => {
    const { servicio } = crear(jest.fn().mockResolvedValue([]));
    const error = await servicio.ficha('9999').catch((e: ErrorApi) => e);
    expect((error as ErrorApi).estadoHttp).toBe(404);
    expect((error as ErrorApi).message).toBe('No encontramos ese vuelo.');
  });

  it('el código viaja como parámetro, no en el SQL', async () => {
    const { servicio, query } = crear(jest.fn().mockResolvedValue([]));
    await servicio.ficha('1005').catch(() => undefined);
    const [sql, parametros] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toContain('1005');
    expect(parametros).toEqual([1005]);
  });

  it('HU-13: los destacados traen el porcentaje y el precio «desde» junto al costo base', async () => {
    const { servicio, query } = crear(
      jest
        .fn()
        .mockResolvedValue([fila({ cupos_economica: 150, cupos_primera: 20 })]),
    );
    const [d] = await servicio.destacados();
    expect(d).toMatchObject({
      costoDesde: 210000,
      promocion: 25,
      precioDesde: 157500,
    });
    const sql = (query.mock.calls[0] as [string])[0];
    expect(sql).toContain(precioVueloSql('v'));
  });

  it('HU-13: sin promoción el precio «desde» es el costo base y el porcentaje es null', async () => {
    const { servicio } = crear(
      jest.fn().mockResolvedValue([
        fila({
          promocion: null,
          precio_economica: '210000',
          cupos_economica: 5,
          cupos_primera: 0,
        }),
      ]),
    );
    const [d] = await servicio.destacados();
    expect(d).toMatchObject({
      costoDesde: 210000,
      promocion: null,
      precioDesde: 210000,
    });
  });

  it('O6: con la económica en 0 y primera con cupo, «desde» es el costo y el precio de primera', async () => {
    const { servicio } = crear(
      jest
        .fn()
        .mockResolvedValue([fila({ cupos_economica: 0, cupos_primera: 3 })]),
    );
    const [d] = await servicio.destacados();
    expect(d).toMatchObject({
      costoDesde: 480000,
      promocion: 25,
      precioDesde: 360000,
    });
  });

  it('O6: el DTO no trae agotado, costoEconomica ni precioEconomica', async () => {
    const { servicio } = crear(
      jest
        .fn()
        .mockResolvedValue([fila({ cupos_economica: 1, cupos_primera: 1 })]),
    );
    const [d] = await servicio.destacados();
    expect(Object.keys(d).sort()).toEqual(
      [
        'codigo',
        'costoDesde',
        'destino',
        'imagenUrl',
        'origen',
        'precioDesde',
        'promocion',
        'salida',
        'tipo',
      ].sort(),
    );
  });

  it('O6: el filtro de cupos va en el WHERE, antes del LIMIT, y no hay consulta aparte de cupos', async () => {
    const cuposDeVuelos = jest.fn();
    const query = jest.fn().mockResolvedValue([]);
    const servicio = new VuelosPublicoService(
      { query } as unknown as DataSource,
      { cuposDeVuelos } as unknown as DisponibilidadService,
      {} as unknown as AlmacenamientoService,
    );
    await servicio.destacados();
    const sql = (query.mock.calls[0] as [string])[0];
    const donde = sql.slice(sql.indexOf('WHERE'), sql.indexOf('ORDER BY'));
    expect(donde).toContain(cuposClaseSql('v', Clase.ECONOMICA));
    expect(donde).toContain(cuposClaseSql('v', Clase.PRIMERA));
    expect(sql.indexOf('ORDER BY')).toBeLessThan(sql.indexOf('LIMIT'));
    expect(cuposDeVuelos).not.toHaveBeenCalled();
  });

  it('HU-13: la ficha de un PROGRAMADO trae promoción y, por clase, costo base y precio final', async () => {
    const { servicio } = crear(jest.fn().mockResolvedValue([fila()]));
    const f = await servicio.ficha('1009');
    expect(f.promocion).toBe(25);
    expect(f.clases).toEqual({
      ECONOMICA: { costo: 210000, precio: 157500, cupos: 150 },
      PRIMERA: { costo: 480000, precio: 360000, cupos: 20 },
    });
  });

  it.each([EstadoVuelo.CANCELADO, EstadoVuelo.REALIZADO])(
    'HU-13: la ficha de un %s sigue sin precios ni promoción',
    async (estado) => {
      const { servicio } = crear(
        jest.fn().mockResolvedValue([fila({ estado, visible: false })]),
      );
      const f = await servicio.ficha('1009');
      expect(f.clases).toBeNull();
      expect(f.promocion).toBeNull();
    },
  );

  it('HU-13: un PROGRAMADO con salida pasada se trata como REALIZADO, sin precios', async () => {
    const { servicio } = crear(
      jest.fn().mockResolvedValue([fila({ pasado: true, visible: false })]),
    );
    const f = await servicio.ficha('1009');
    expect(f).toMatchObject({
      estado: 'REALIZADO',
      clases: null,
      promocion: null,
    });
  });
});
