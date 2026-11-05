import { Logger } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { CuerpoError, ErrorApi } from '../common/errores/error-api';
import { NoticiasService } from '../noticias/noticias.service';
import { Ciudad } from './entities/ciudad.entity';
import { ProgramarVueloDto } from './dto/programar-vuelo.dto';
import { ProgramacionService } from './programacion.service';

const ID_PEREIRA = '11111111-1111-1111-1111-111111111111';
const ID_BOGOTA = '22222222-2222-2222-2222-222222222222';
const ID_MADRID = '33333333-3333-3333-3333-333333333333';
const ID_LONDRES = '44444444-4444-4444-4444-444444444444';

const ciudad = (
  id: string,
  nombre: string,
  pais: string,
  latitud: number,
  longitud: number,
  zona: string,
  habilitada = true,
): Ciudad => ({
  id,
  nombre,
  codigoPais: pais,
  latitud,
  longitud,
  zonaHoraria: zona,
  habilitadaInternacional: habilitada,
});

const CIUDADES = [
  ciudad(ID_PEREIRA, 'Pereira', 'CO', 4.8133, -75.6961, 'America/Bogota'),
  ciudad(ID_BOGOTA, 'Bogotá', 'CO', 4.711, -74.0721, 'America/Bogota'),
  ciudad(ID_MADRID, 'Madrid', 'ES', 40.4168, -3.7038, 'Europe/Madrid'),
  ciudad(ID_LONDRES, 'Londres', 'GB', 51.5074, -0.1278, 'Europe/London'),
];

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(8),
]);

// 2026-06-01 12:00 en Bogotá (UTC-5) = 17:00 UTC.
const AHORA = new Date('2026-06-01T17:00:00Z');

function crear(opciones: { falloTransaccion?: Error } = {}) {
  const ciudades = {
    find: jest.fn(({ where }: { where: { id: { value: string[] } } }) =>
      Promise.resolve(CIUDADES.filter((c) => where.id.value.includes(c.id))),
    ),
  };
  const manager = {
    query: jest.fn((sql: string) => {
      if (sql.includes('INSERT INTO vuelo')) {
        return Promise.resolve([{ codigo_vuelo: 1018 }]);
      }
      return Promise.resolve([]);
    }),
  };
  const dataSource = {
    transaction: jest.fn((fn: (m: unknown) => Promise<unknown>) =>
      opciones.falloTransaccion
        ? Promise.reject(opciones.falloTransaccion)
        : fn(manager),
    ),
  };
  const almacenamiento = {
    validarImagenSubida: jest.fn(),
    guardarImagenVuelo: jest.fn(() =>
      Promise.resolve({
        clave: 'vuelos/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png',
      }),
    ),
    borrarImagenVuelo: jest.fn(() => Promise.resolve()),
    urlImagenVuelo: jest.fn((c: string | null) => `url:${c ?? 'defecto'}`),
  };
  const noticias = {
    publicarVuelo: jest.fn(() => Promise.resolve()),
    notificarVueloNuevo: jest.fn(() => Promise.resolve()),
  };
  const servicio = new ProgramacionService(
    ciudades as unknown as Repository<Ciudad>,
    dataSource as unknown as DataSource,
    almacenamiento as unknown as AlmacenamientoService,
    noticias as unknown as NoticiasService,
  );
  return { servicio, almacenamiento, noticias, dataSource, manager };
}

const valido = (extra: Partial<ProgramarVueloDto> = {}): ProgramarVueloDto => ({
  tipo: 'NACIONAL',
  idOrigen: ID_PEREIRA,
  idDestino: ID_BOGOTA,
  fecha: '2026-06-10',
  hora: '10:00',
  costoEconomica: '250000',
  costoPrimera: '600000',
  ...extra,
});

async function errorDe(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (error) {
    return error as ErrorApi;
  }
  throw new Error('Se esperaba un error');
}

const campos = (e: ErrorApi) => (e.errores ?? []).map((x) => x.campo).sort();

let logError: jest.SpyInstance;

describe('ProgramacionService', () => {
  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  describe('calcular', () => {
    it('con solo el origen devuelve la zona con la fecha dada', async () => {
      const { servicio } = crear();
      const r = await servicio.calcular(
        {
          tipo: TipoVuelo.INTERNACIONAL,
          idOrigen: ID_MADRID,
          fecha: '2026-07-01',
        },
        AHORA,
      );
      expect(r).toEqual({
        zonaOrigen: 'UTC+2',
        tipo: 'INTERNACIONAL',
        duracionMinutos: null,
        salida: null,
        llegada: null,
      });
    });

    it('sin fecha usa la de hoy en la zona del origen', async () => {
      const { servicio } = crear();
      const r = await servicio.calcular(
        { tipo: TipoVuelo.INTERNACIONAL, idOrigen: ID_MADRID },
        AHORA,
      );
      expect(r.zonaOrigen).toBe('UTC+2');
    });

    it('la llegada va en la hora del destino', async () => {
      const { servicio } = crear();
      const r = await servicio.calcular(
        {
          tipo: TipoVuelo.INTERNACIONAL,
          idOrigen: ID_BOGOTA,
          idDestino: ID_MADRID,
          fecha: '2026-07-01',
          hora: '10:00',
        },
        AHORA,
      );
      expect(r.tipo).toBe('INTERNACIONAL');
      expect(r.salida?.zona).toBe('UTC-5');
      expect(r.llegada?.ciudad).toBe('Madrid');
      expect(r.llegada?.zona).toBe('UTC+2');
    });

    it('una ruta que no corresponde al tipo es error en la ciudad que sobra', async () => {
      const { servicio } = crear();
      const e = await errorDe(
        servicio.calcular({
          tipo: TipoVuelo.NACIONAL,
          idOrigen: ID_PEREIRA,
          idDestino: ID_MADRID,
        }),
      );
      expect(e.errores?.[0].campo).toBe('idDestino');
    });

    it('una ciudad inexistente es error de su campo', async () => {
      const { servicio } = crear();
      const e = await errorDe(
        servicio.calcular({
          tipo: TipoVuelo.NACIONAL,
          idOrigen: ID_BOGOTA,
          idDestino: '99999999-9999-9999-9999-999999999999',
        }),
      );
      expect(campos(e)).toEqual(['idDestino']);
    });
  });

  describe('programar', () => {
    it('acumula todos los errores a la vez y no escribe nada', async () => {
      const { servicio, almacenamiento, dataSource } = crear();
      almacenamiento.validarImagenSubida.mockImplementation(() => {
        throw new ErrorApi(400, 'ARCHIVO_INVALIDO', 'Imagen no válida.');
      });
      const e = await errorDe(
        servicio.programar(
          valido({
            idOrigen: ID_MADRID,
            idDestino: ID_LONDRES,
            fecha: 'x',
            hora: '99:99',
            costoEconomica: '0',
            costoPrimera: '',
          }),
          { buffer: PNG, size: PNG.length },
          AHORA,
        ),
      );
      expect(e.estadoHttp).toBe(400);
      expect(campos(e)).toEqual([
        'costoEconomica',
        'costoPrimera',
        'fecha',
        'hora',
        'idDestino',
        'imagen',
      ]);
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(almacenamiento.guardarImagenVuelo).not.toHaveBeenCalled();
    });

    it('tipo ausente o inválido es error en tipo, junto con los demás errores', async () => {
      const { servicio, dataSource } = crear();
      const sin = await errorDe(
        servicio.programar(
          valido({ tipo: undefined, costoEconomica: '0' }),
          undefined,
          AHORA,
        ),
      );
      expect(campos(sin)).toEqual(['costoEconomica', 'tipo']);
      const malo = await errorDe(
        servicio.programar(valido({ tipo: 'CARGUERO' }), undefined, AHORA),
      );
      expect(campos(malo)).toEqual(['tipo']);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('una ruta que no corresponde al tipo es error de la ciudad que sobra', async () => {
      const { servicio, dataSource } = crear();
      const nacionalConMadrid = await errorDe(
        servicio.programar(valido({ idDestino: ID_MADRID }), undefined, AHORA),
      );
      expect(campos(nacionalConMadrid)).toEqual(['idDestino']);
      const internacionalColombianas = await errorDe(
        servicio.programar(valido({ tipo: 'INTERNACIONAL' }), undefined, AHORA),
      );
      expect(campos(internacionalColombianas)).toEqual(['idDestino']);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('guarda el tipo elegido y la anticipación usa ese tipo', async () => {
      const { servicio, manager } = crear();
      // A 4 h: vale en nacional (3 h) pero no en internacional (6 h).
      const internacional = valido({
        tipo: 'INTERNACIONAL',
        idDestino: ID_MADRID,
        fecha: '2026-06-01',
        hora: '16:00',
      });
      const e = await errorDe(
        servicio.programar(internacional, undefined, AHORA),
      );
      expect(campos(e)).toEqual(['fecha', 'hora']);
      const r = await servicio.programar(
        { ...internacional, fecha: '2026-06-01', hora: '18:00' },
        undefined,
        AHORA,
      );
      expect(r.tipo).toBe('INTERNACIONAL');
      const insercion = manager.query.mock.calls.find(([sql]) =>
        String(sql).includes('INSERT INTO vuelo'),
      ) as unknown[];
      expect((insercion[1] as unknown[])[2]).toBe('INTERNACIONAL');
    });

    it('rechaza la salida a menos de la anticipación con error en la fecha', async () => {
      const { servicio } = crear();
      // Salida a 2 h de AHORA en Bogotá.
      const e = await errorDe(
        servicio.programar(
          valido({ fecha: '2026-06-01', hora: '14:00' }),
          undefined,
          AHORA,
        ),
      );
      expect(campos(e)).toEqual(['fecha', 'hora']);
    });

    it('acepta la salida justo a 3 horas en nacional', async () => {
      const { servicio } = crear();
      const r = await servicio.programar(
        valido({ fecha: '2026-06-01', hora: '15:00' }),
        undefined,
        AHORA,
      );
      expect(r.codigo).toBe(1018);
    });

    it('primera menor que económica es error de costoPrimera', async () => {
      const { servicio } = crear();
      const e = await errorDe(
        servicio.programar(
          valido({ costoEconomica: '500000', costoPrimera: '400000' }),
          undefined,
          AHORA,
        ),
      );
      expect(campos(e)).toEqual(['costoPrimera']);
    });

    it('crea el vuelo sin imagen y devuelve la ilustración por defecto', async () => {
      const { servicio, noticias, manager } = crear();
      const r = await servicio.programar(valido(), undefined, AHORA);
      expect(r).toMatchObject({
        codigo: 1018,
        tipo: 'NACIONAL',
        duracionMinutos: 45,
        imagenOmitida: false,
        imagenUrl: 'url:defecto',
        costoEconomica: 250000,
      });
      expect(manager.query).toHaveBeenCalledWith(
        expect.stringContaining('pg_advisory_xact_lock'),
        [`${ID_PEREIRA}:${ID_BOGOTA}`],
      );
      expect(noticias.publicarVuelo).toHaveBeenCalledTimes(1);
      expect(noticias.notificarVueloNuevo).toHaveBeenCalledTimes(1);
    });

    it('si el almacenamiento falla crea el vuelo sin imagen y lo indica', async () => {
      const { servicio, almacenamiento, noticias } = crear();
      almacenamiento.guardarImagenVuelo.mockRejectedValue(new Error('red'));
      const r = await servicio.programar(
        valido(),
        { buffer: PNG, size: PNG.length },
        AHORA,
      );
      expect(r.imagenOmitida).toBe(true);
      expect(r.imagenUrl).toBe('url:defecto');
      expect(logError).toHaveBeenCalled();
      expect(noticias.notificarVueloNuevo).toHaveBeenCalled();
    });

    it('si la transacción falla borra la imagen ya subida, no avisa por correo y relanza', async () => {
      const { servicio, almacenamiento, noticias } = crear({
        falloTransaccion: new Error('base caída'),
      });
      await expect(
        servicio.programar(valido(), { buffer: PNG, size: PNG.length }, AHORA),
      ).rejects.toThrow('base caída');
      expect(almacenamiento.borrarImagenVuelo).toHaveBeenCalledWith(
        'vuelos/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png',
      );
      expect(noticias.notificarVueloNuevo).not.toHaveBeenCalled();
    });

    it('un choque (409) dentro de la transacción borra la imagen', async () => {
      const { servicio, almacenamiento, manager, noticias } = crear();
      manager.query.mockImplementation((sql: string) =>
        Promise.resolve(
          sql.includes('FROM vuelo')
            ? [{ codigo_vuelo: 1010, salida: new Date('2026-06-10T15:20:00Z') }]
            : [],
        ),
      );
      const e = await errorDe(
        servicio.programar(valido(), { buffer: PNG, size: PNG.length }, AHORA),
      );
      expect(e.estadoHttp).toBe(409);
      expect(
        (e as unknown as { errores: CuerpoError['errores'] }).errores?.[0]
          .campo,
      ).toBe('hora');
      expect(e.message).toContain('1010');
      expect(almacenamiento.borrarImagenVuelo).toHaveBeenCalled();
      expect(noticias.notificarVueloNuevo).not.toHaveBeenCalled();
    });

    it('un fallo al avisar por correo no cambia el resultado', async () => {
      const { servicio, noticias } = crear();
      noticias.notificarVueloNuevo.mockRejectedValue(new Error('correo'));
      const r = await servicio.programar(valido(), undefined, AHORA);
      expect(r.codigo).toBe(1018);
    });
  });
});
