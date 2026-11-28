import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { TipoNoticia } from '../common/enums/tipo-noticia.enum';
import { CorreoService } from '../correo/correo.service';
import {
  DatosNoticiaCancelacion,
  DatosNoticiaPromocion,
  DatosNoticiaVuelo,
  NoticiasService,
} from './noticias.service';

const DATOS: DatosNoticiaVuelo = {
  codigoVuelo: 1018,
  origen: 'Medellín',
  destino: 'Bogotá',
  salida: {
    instante: '2026-11-18T11:40:00.000Z',
    fecha: '18/11/2026',
    hora: '06:40',
    ciudad: 'Medellín',
    zona: 'UTC-5',
  },
  costoEconomica: '205000',
};

const PROMOCION: DatosNoticiaPromocion = {
  idPromocion: 'promo-1',
  codigoVuelo: 1009,
  origen: 'Bogotá',
  destino: 'Miami',
  salida: {
    instante: '2026-11-05T11:50:00.000Z',
    fecha: '05/11/2026',
    hora: '06:50',
    ciudad: 'Bogotá',
    zona: 'UTC-5',
  },
  porcentaje: 10,
};

const CANCELACION: DatosNoticiaCancelacion = {
  codigoVuelo: 1019,
  origen: 'Medellín',
  destino: 'Bogotá',
  salida: DATOS.salida,
  motivo: 'Tormenta en la ruta',
};

function crear(query: jest.Mock) {
  const correo = { enviar: jest.fn() };
  const config = { getOrThrow: jest.fn(() => 'http://localhost:4200/') };
  const servicio = new NoticiasService(
    { query } as unknown as DataSource,
    correo as unknown as CorreoService,
    config as unknown as ConfigService,
    {
      urlImagenVuelo: (c: string | null) => `url:${c ?? 'defecto'}`,
    } as unknown as AlmacenamientoService,
  );
  return { servicio, correo };
}

let logError: jest.SpyInstance;

describe('NoticiasService', () => {
  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('publicarVuelo inserta la noticia VUELO con el manager recibido', async () => {
    const manager = { query: jest.fn().mockResolvedValue([]) };
    const { servicio } = crear(jest.fn());
    await servicio.publicarVuelo(manager as unknown as EntityManager, DATOS);
    const [sql, parametros] = manager.query.mock.calls[0] as [
      string,
      unknown[],
    ];
    expect(sql).toContain('INSERT INTO noticia');
    expect(parametros).toEqual([
      'VUELO',
      'Medellín → Bogotá',
      'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5\nDesde $205.000',
      1018,
    ]);
  });

  it('actualizarVuelo cambia título y contenido, no toca fecha_publicacion ni envía correo', async () => {
    const manager = { query: jest.fn().mockResolvedValue([]) };
    const { servicio, correo } = crear(jest.fn());
    await servicio.actualizarVuelo(manager as unknown as EntityManager, DATOS);
    const [sql, parametros] = manager.query.mock.calls[0] as [
      string,
      unknown[],
    ];
    expect(sql).toContain('UPDATE noticia SET titulo = $1, contenido = $2');
    expect(sql).not.toContain('fecha_publicacion');
    expect(sql).toContain('tipo = $4');
    expect(parametros).toEqual([
      'Medellín → Bogotá',
      'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5\nDesde $205.000',
      1018,
      'VUELO',
    ]);
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('publicarPromocion inserta la noticia PROMOCION con el id de la promoción, sin precio', async () => {
    const manager = { query: jest.fn().mockResolvedValue([]) };
    const { servicio, correo } = crear(jest.fn());
    await servicio.publicarPromocion(
      manager as unknown as EntityManager,
      PROMOCION,
    );
    const [sql, parametros] = manager.query.mock.calls[0] as [
      string,
      unknown[],
    ];
    expect(sql).toContain('INSERT INTO noticia');
    expect(sql).toContain('id_promocion');
    expect(parametros).toEqual([
      'PROMOCION',
      'Bogotá → Miami',
      '10 % de descuento en las dos clases\nVuelo 1009 · Sale el 05/11/2026 a las 06:50 · Bogotá, UTC-5',
      1009,
      'promo-1',
    ]);
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('publicarCancelacion inserta la noticia CANCELACION con el código del vuelo y el motivo', async () => {
    const manager = { query: jest.fn().mockResolvedValue([]) };
    const { servicio, correo } = crear(jest.fn());
    await servicio.publicarCancelacion(
      manager as unknown as EntityManager,
      CANCELACION,
    );
    const [sql, parametros] = manager.query.mock.calls[0] as [
      string,
      unknown[],
    ];
    expect(sql).toContain('INSERT INTO noticia');
    expect(parametros).toEqual([
      'CANCELACION',
      'Vuelo 1019 cancelado por fuerza mayor',
      'Medellín → Bogotá\nSale el 18/11/2026 a las 06:40 · Medellín, UTC-5\nMotivo: Tormenta en la ruta',
      1019,
    ]);
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  it('notificarPromocion envía un correo por suscrito ACTIVO con asunto, ruta y enlaces', async () => {
    const query = jest
      .fn()
      .mockResolvedValue([{ correo: 'a@x.co' }, { correo: 'b@x.co' }]);
    const { servicio, correo } = crear(query);
    await servicio.notificarPromocion(PROMOCION);
    expect(correo.enviar).toHaveBeenCalledTimes(2);
    const primero = (
      correo.enviar.mock.calls as [
        { para: string; asunto: string; html: string },
      ][]
    )[0][0];
    expect(primero.para).toBe('a@x.co');
    expect(primero.asunto).toBe('Promoción del 10 %: Bogotá → Miami');
    expect(primero.html).toContain('http://localhost:4200/vuelos/1009');
    expect(primero.html).toContain('http://localhost:4200/perfil');
    const sql = (query.mock.calls[0] as [string])[0];
    expect(sql).toContain("u.estado = 'ACTIVO'");
    expect(sql).toContain('suscrito_noticias = true');
  });

  it('notificarPromocion no propaga el fallo de la consulta ni del envío', async () => {
    const falla = crear(jest.fn().mockRejectedValue(new Error('base caída')));
    await expect(
      falla.servicio.notificarPromocion(PROMOCION),
    ).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalled();

    const envio = crear(jest.fn().mockResolvedValue([{ correo: 'a@x.co' }]));
    envio.correo.enviar.mockImplementation(() => {
      throw new Error('boom');
    });
    await expect(
      envio.servicio.notificarPromocion(PROMOCION),
    ).resolves.toBeUndefined();
  });

  it('notificarVueloNuevo envía un correo por destinatario con los enlaces', async () => {
    const query = jest
      .fn()
      .mockResolvedValue([{ correo: 'a@x.co' }, { correo: 'b@x.co' }]);
    const { servicio, correo } = crear(query);
    await servicio.notificarVueloNuevo(DATOS);
    expect(correo.enviar).toHaveBeenCalledTimes(2);
    const primero = (
      correo.enviar.mock.calls as [{ para: string; html: string }][]
    )[0][0];
    expect(primero.para).toBe('a@x.co');
    expect(primero.html).toContain('http://localhost:4200/vuelos/1018');
    expect(primero.html).toContain('http://localhost:4200/perfil');
    const sql = (query.mock.calls[0] as [string])[0];
    expect(sql).toContain("u.estado = 'ACTIVO'");
    expect(sql).toContain('suscrito_noticias = true');
  });

  it('no propaga el fallo de la consulta de destinatarios (B2.5)', async () => {
    const { servicio, correo } = crear(
      jest.fn().mockRejectedValue(new Error('base caída')),
    );
    await expect(servicio.notificarVueloNuevo(DATOS)).resolves.toBeUndefined();
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalled();
  });

  it('no propaga un fallo al enviar', async () => {
    const { servicio, correo } = crear(
      jest.fn().mockResolvedValue([{ correo: 'a@x.co' }]),
    );
    correo.enviar.mockImplementation(() => {
      throw new Error('boom');
    });
    await expect(servicio.notificarVueloNuevo(DATOS)).resolves.toBeUndefined();
  });

  describe('listar (023)', () => {
    const base = {
      fecha_publicacion: new Date('2026-11-21T04:45:00Z'),
      tipo_vuelo: 'NACIONAL',
      salida: new Date('2026-12-01T15:30:00Z'),
      imagen: null,
      origen: 'Pereira',
      zona_origen: 'America/Bogota',
      destino: 'Cartagena',
      costo: '200000',
      promocion: null,
      precio_economica: '200000',
    };

    it('arma título, ruta, salida con zona, imagen y precio sin promoción; sin motivo en VUELO', async () => {
      const query = jest
        .fn()
        .mockResolvedValueOnce([{ n: '12' }])
        .mockResolvedValueOnce([
          {
            ...base,
            id_noticia: 'id-1',
            tipo: 'VUELO',
            contenido: 'Sale\nDesde $200.000',
            codigo_vuelo: 1001,
          },
        ]);
      const { servicio } = crear(query);
      const r = await servicio.listar(2);
      expect(r).toEqual({
        elementos: [
          {
            id: 'id-1',
            tipo: 'VUELO',
            titulo: 'Nuevo vuelo Pereira → Cartagena',
            codigoVuelo: 1001,
            tipoVuelo: 'NACIONAL',
            origen: 'Pereira',
            destino: 'Cartagena',
            salida: {
              instante: '2026-12-01T15:30:00.000Z',
              fecha: '01/12/2026',
              hora: '10:30',
              ciudad: 'Pereira',
              zona: 'UTC-5',
            },
            fechaPublicacion: '20/11/2026 23:45',
            imagenUrl: 'url:defecto',
            precio: {
              costo: '200000',
              precioFinal: '200000',
              porcentaje: null,
            },
            motivo: null,
          },
        ],
        total: 12,
        pagina: 2,
        tamano: 10,
      });
    });

    it('PROMOCION lleva el precio con la mejor promoción vigente', async () => {
      const query = jest
        .fn()
        .mockResolvedValueOnce([{ n: '1' }])
        .mockResolvedValueOnce([
          {
            ...base,
            id_noticia: 'id-2',
            tipo: 'PROMOCION',
            contenido: 'x',
            codigo_vuelo: 1002,
            promocion: 20,
            precio_economica: '160000',
          },
        ]);
      const { servicio } = crear(query);
      const [n] = (await servicio.listar(1)).elementos;
      expect(n.titulo).toBe('Promoción Pereira → Cartagena');
      expect(n.precio).toEqual({
        costo: '200000',
        precioFinal: '160000',
        porcentaje: 20,
      });
      expect(n.motivo).toBeNull();
    });

    it.each([
      ['con motivo', 'Pereira → Cartagena\nSale\nMotivo: Tormenta', 'Tormenta'],
      ['sin motivo', 'Pereira → Cartagena\nSale', null],
    ])('CANCELACION %s: sin precio', async (_d, contenido, motivo) => {
      const query = jest
        .fn()
        .mockResolvedValueOnce([{ n: '1' }])
        .mockResolvedValueOnce([
          {
            ...base,
            id_noticia: 'id-3',
            tipo: 'CANCELACION',
            contenido,
            codigo_vuelo: 1040,
          },
        ]);
      const { servicio } = crear(query);
      const [n] = (await servicio.listar(1)).elementos;
      expect(n.titulo).toBe('Vuelo 1040 cancelado por fuerza mayor');
      expect(n.precio).toBeNull();
      expect(n.motivo).toBe(motivo);
    });

    it('consulta parametrizada: tipo, horas de vigencia, límite y desplazamiento', async () => {
      const query = jest
        .fn()
        .mockResolvedValueOnce([{ n: '0' }])
        .mockResolvedValueOnce([]);
      const { servicio } = crear(query);
      await servicio.listar(3, TipoNoticia.PROMOCION);
      const [sqlConteo, parConteo] = query.mock.calls[0] as [string, unknown[]];
      const [sql, parametros] = query.mock.calls[1] as [string, unknown[]];
      expect(parConteo).toEqual(['PROMOCION', 720]);
      expect(parametros).toEqual(['PROMOCION', 720, 10, 20]);
      for (const s of [sqlConteo, sql]) {
        expect(s).toContain("interval '1 hour'");
        expect(s).toContain('$1::varchar IS NULL OR n.tipo = $1::varchar');
      }
      expect(sql).toContain('ORDER BY n.fecha_publicacion DESC');
      expect(sql).toContain('AS precio_economica');
      expect(sql).toContain('p.activa');
    });

    it('sin tipo, el filtro llega como null', async () => {
      const query = jest
        .fn()
        .mockResolvedValueOnce([{ n: '0' }])
        .mockResolvedValueOnce([]);
      const { servicio } = crear(query);
      await servicio.listar(1);
      expect((query.mock.calls[1] as [string, unknown[]])[1]).toEqual([
        null,
        720,
        10,
        0,
      ]);
    });
  });
});
