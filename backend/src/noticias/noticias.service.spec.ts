import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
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
      'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5\nDesde $ 205.000',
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
      'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5\nDesde $ 205.000',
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

  it('notificarCancelacion envía solo a suscritos ACTIVOS y no propaga fallos', async () => {
    const query = jest
      .fn()
      .mockResolvedValue([{ correo: 'a@x.co' }, { correo: 'b@x.co' }]);
    const { servicio, correo } = crear(query);
    await servicio.notificarCancelacion(CANCELACION);
    expect(correo.enviar).toHaveBeenCalledTimes(2);
    const primero = (
      correo.enviar.mock.calls as [
        { para: string; asunto: string; html: string },
      ][]
    )[0][0];
    expect(primero.asunto).toBe('Vuelo 1019 cancelado por fuerza mayor');
    expect(primero.html).toContain('Motivo: Tormenta en la ruta');
    const sql = (query.mock.calls[0] as [string])[0];
    expect(sql).toContain("u.estado = 'ACTIVO'");
    expect(sql).toContain('suscrito_noticias = true');

    const falla = crear(jest.fn().mockRejectedValue(new Error('caída')));
    await expect(
      falla.servicio.notificarCancelacion(CANCELACION),
    ).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalled();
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

  it('listar: pagina de 10, hora de Colombia, imagen del vuelo y SQL de vigencia (B7)', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ n: '12' }])
      .mockResolvedValueOnce([
        {
          id_noticia: 'id-1',
          tipo: 'VUELO',
          titulo: 'A → B',
          contenido: 'x\ny',
          fecha_publicacion: new Date('2026-11-21T04:45:00Z'),
          codigo_vuelo: 1001,
          imagen: null,
          porcentaje_descuento: null,
        },
        {
          id_noticia: 'id-2',
          tipo: 'PROMOCION',
          titulo: 'C → D',
          contenido: 'z',
          fecha_publicacion: new Date('2026-11-21T04:45:00Z'),
          codigo_vuelo: 1002,
          imagen: null,
          porcentaje_descuento: 25,
        },
      ]);
    const { servicio } = crear(query);
    const r = await servicio.listar(2);
    expect(r).toEqual({
      elementos: [
        {
          id: 'id-1',
          tipo: 'VUELO',
          titulo: 'A → B',
          contenido: 'x\ny',
          fechaPublicacion: '20/11/2026 23:45',
          codigoVuelo: 1001,
          imagenUrl: 'url:defecto',
          porcentaje: null,
        },
        {
          id: 'id-2',
          tipo: 'PROMOCION',
          titulo: 'C → D',
          contenido: 'z',
          fechaPublicacion: '20/11/2026 23:45',
          codigoVuelo: 1002,
          imagenUrl: 'url:defecto',
          porcentaje: 25,
        },
      ],
      total: 12,
      pagina: 2,
      tamano: 10,
    });
    const [sql, parametros] = query.mock.calls[1] as [string, unknown[]];
    expect(sql).toContain('ORDER BY n.fecha_publicacion DESC');
    expect(sql).toContain("n.tipo = 'CANCELACION'");
    expect(sql).toContain('p.activa');
    expect(sql).toContain('pr.porcentaje_descuento');
    expect(parametros).toEqual([10]);
  });
});
