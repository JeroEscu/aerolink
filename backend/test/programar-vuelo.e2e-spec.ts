import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DateTime } from 'luxon';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  AlmacenamientoService,
  CARPETA_UPLOADS,
} from '../src/almacenamiento/almacenamiento.service';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreoService } from '../src/correo/correo.service';
import { NoticiasService } from '../src/noticias/noticias.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { ciudadPorNombre } from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(32)]);

interface HoraRespuesta {
  instante: string;
  fecha: string;
  hora: string;
  ciudad: string;
  zona: string;
}

interface RespuestaVuelo {
  codigo: number;
  tipo: string;
  origen: string;
  destino: string;
  duracionMinutos: number;
  salida: HoraRespuesta;
  llegada: HoraRespuesta;
  costoEconomica: number;
  costoPrimera: number;
  imagenUrl: string;
  imagenOmitida: boolean;
}

/** Fecha local (AAAA-MM-DD) dentro de `dias` días en la zona dada. */
const fechaEn = (dias: number, zona: string) =>
  DateTime.now().setZone(zona).plus({ days: dias }).toFormat('yyyy-MM-dd');

describe('Programar vuelo (e2e, HU-9)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tokenAdmin: string;
  let correo: CorreoService;

  const http = () => request(app.getHttpServer());
  const idCiudad = async (nombre: string) =>
    (await ciudadPorNombre(ds, nombre)).id;

  /** Borra del disco las imágenes de los vuelos creados por la prueba. */
  const borrarImagenes = async () => {
    const filas: { imagen: string }[] = await ds.query(
      `SELECT imagen FROM vuelo WHERE imagen IS NOT NULL`,
    );
    for (const f of filas) {
      await app.get(AlmacenamientoService).borrarImagenVuelo(f.imagen);
    }
  };

  const cuerpoValido = async (extra: Record<string, string> = {}) => ({
    tipo: 'NACIONAL',
    idOrigen: await idCiudad('Pereira'),
    idDestino: await idCiudad('Bogotá'),
    fecha: fechaEn(10, 'America/Bogota'),
    hora: '10:00',
    costoEconomica: '250000',
    costoPrimera: '600000',
    ...extra,
  });

  const programar = (
    campos: Record<string, string>,
    imagen?: { buffer: Buffer; nombre: string },
    token = tokenAdmin,
  ) => {
    let r = http()
      .post('/api/admin/vuelos')
      .set('Authorization', `Bearer ${token}`);
    for (const [k, v] of Object.entries(campos)) {
      r = r.field(k, v);
    }
    if (imagen) {
      r = r.attach('imagen', imagen.buffer, imagen.nombre);
    }
    return r;
  };

  const contar = async (tabla: string): Promise<number> => {
    const filas: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM ${tabla}`,
    );
    return Number(filas[0].n);
  };

  const camposError = (r: { body: unknown }) =>
    ((r.body as CuerpoError).errores ?? []).map((e) => e.campo).sort();

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
  });

  afterAll(async () => {
    await borrarImagenes();
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    jest.restoreAllMocks();
    await borrarImagenes();
    await limpiarBase(ds);
    correo.limpiar();
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    tokenAdmin = firmarToken(admin.id);
  });

  describe('GET /api/admin/vuelos/calculo', () => {
    const calculo = (consulta: Record<string, string>) =>
      http()
        .get('/api/admin/vuelos/calculo')
        .query(consulta)
        .set('Authorization', `Bearer ${tokenAdmin}`);

    it('B1.12: con solo el origen devuelve la zona', async () => {
      const r = await calculo({
        tipo: 'INTERNACIONAL',
        idOrigen: await idCiudad('Madrid'),
        fecha: '2026-01-15',
      }).expect(200);
      expect(r.body).toEqual({
        zonaOrigen: 'UTC+1',
        tipo: 'INTERNACIONAL',
        duracionMinutos: null,
        salida: null,
        llegada: null,
      });
    });

    it('B1.12: con la ruta completa devuelve tipo y duración', async () => {
      const r = await calculo({
        tipo: 'NACIONAL',
        idOrigen: await idCiudad('Pereira'),
        idDestino: await idCiudad('Bogotá'),
      }).expect(200);
      expect(r.body).toMatchObject({
        zonaOrigen: 'UTC-5',
        tipo: 'NACIONAL',
        duracionMinutos: 45,
        salida: null,
        llegada: null,
      });
    });

    it('B1.12: con fecha y hora devuelve salida en el origen y llegada en el destino', async () => {
      const r = await calculo({
        tipo: 'INTERNACIONAL',
        idOrigen: await idCiudad('Medellín'),
        idDestino: await idCiudad('Londres'),
        fecha: '2026-11-20',
        hora: '23:45',
      }).expect(200);
      const cuerpo = r.body as {
        tipo: string;
        duracionMinutos: number;
        salida: HoraRespuesta;
        llegada: HoraRespuesta;
      };
      expect(cuerpo.tipo).toBe('INTERNACIONAL');
      expect(cuerpo.salida).toEqual({
        instante: '2026-11-21T04:45:00.000Z',
        fecha: '20/11/2026',
        hora: '23:45',
        ciudad: 'Medellín',
        zona: 'UTC-5',
      });
      expect(cuerpo.llegada.ciudad).toBe('Londres');
      expect(cuerpo.llegada.zona).toBe('UTC+0');
      expect(new Date(cuerpo.llegada.instante).getTime()).toBe(
        new Date(cuerpo.salida.instante).getTime() +
          cuerpo.duracionMinutos * 60_000,
      );
    });

    it('B1.12: una ruta no válida da 400 en idDestino con el mensaje del caso', async () => {
      const r = await calculo({
        tipo: 'INTERNACIONAL',
        idOrigen: await idCiudad('Madrid'),
        idDestino: await idCiudad('Londres'),
      }).expect(400);
      const cuerpo = r.body as CuerpoError;
      expect(cuerpo.codigo).toBe('VALIDACION');
      expect(cuerpo.errores).toEqual([
        {
          campo: 'idDestino',
          mensaje:
            'No hay vuelos entre dos ciudades del exterior. Elige una ciudad de Colombia como origen o destino.',
        },
      ]);
    });

    it('B0.4: sin tipo o con un tipo inválido da 400 en tipo', async () => {
      const idOrigen = await idCiudad('Pereira');
      for (const consulta of [{ idOrigen }, { idOrigen, tipo: 'CARGUERO' }]) {
        const r = await calculo(consulta).expect(400);
        expect(camposError(r)).toEqual(['tipo']);
      }
    });

    it('B0.5: la ruta se valida contra el tipo pedido', async () => {
      const r = await calculo({
        tipo: 'NACIONAL',
        idOrigen: await idCiudad('Pereira'),
        idDestino: await idCiudad('Madrid'),
      }).expect(400);
      expect((r.body as CuerpoError).errores).toEqual([
        {
          campo: 'idDestino',
          mensaje:
            'En un vuelo nacional el origen y el destino deben ser capitales de Colombia.',
        },
      ]);
    });

    it('una hora inexistente por cambio de horario da 400 en hora', async () => {
      const r = await calculo({
        tipo: 'INTERNACIONAL',
        idOrigen: await idCiudad('Nueva York'),
        idDestino: await idCiudad('Bogotá'),
        fecha: '2026-03-08',
        hora: '02:30',
      }).expect(400);
      expect((r.body as CuerpoError).errores?.[0].campo).toBe('hora');
    });

    it('un origen que no es un UUID o falta da 400', async () => {
      await calculo({ tipo: 'NACIONAL', idOrigen: 'x' }).expect(400);
      await http()
        .get('/api/admin/vuelos/calculo')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(400);
    });

    it('B1.11: sin token 401; cliente, root y administrador pendiente 403', async () => {
      const consulta = {
        tipo: 'NACIONAL',
        idOrigen: await idCiudad('Pereira'),
      };
      await http().get('/api/admin/vuelos/calculo').query(consulta).expect(401);
      const cliente = await crearCuenta(ds);
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      const pendiente = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        estado: EstadoUsuario.PENDIENTE_REGISTRO,
        datosPersonales: false,
      });
      for (const id of [cliente.id, root.id, pendiente.id]) {
        await http()
          .get('/api/admin/vuelos/calculo')
          .query(consulta)
          .set('Authorization', `Bearer ${firmarToken(id)}`)
          .expect(403);
      }
    });
  });

  describe('POST /api/admin/vuelos', () => {
    it('B1.1: programa Pereira -> Bogotá sin imagen: PROGRAMADO, NACIONAL, 45 min, sin puerta ni imagen', async () => {
      const r = await programar(await cuerpoValido()).expect(201);
      const v = r.body as RespuestaVuelo;
      expect(v).toMatchObject({
        tipo: 'NACIONAL',
        origen: 'Pereira',
        destino: 'Bogotá',
        duracionMinutos: 45,
        costoEconomica: 250000,
        costoPrimera: 600000,
        imagenOmitida: false,
      });
      expect(v.codigo).toBeGreaterThanOrEqual(1001);
      expect(v.imagenUrl).toMatch(/\/recursos\/vuelo-por-defecto\.svg$/);
      expect(v.salida.hora).toBe('10:00');
      expect(v.salida.zona).toBe('UTC-5');
      expect(Object.keys(v).sort()).toEqual(
        [
          'codigo',
          'costoEconomica',
          'costoPrimera',
          'destino',
          'duracionMinutos',
          'imagenOmitida',
          'imagenUrl',
          'llegada',
          'origen',
          'salida',
          'tipo',
        ].sort(),
      );
      const filas: Record<string, unknown>[] = await ds.query(
        `SELECT * FROM vuelo WHERE codigo_vuelo = $1`,
        [v.codigo],
      );
      expect(filas[0]).toMatchObject({
        estado: 'PROGRAMADO',
        tipo: 'NACIONAL',
        imagen: null,
        puerta_embarque: null,
        version: 1,
        duracion_minutos: 45,
      });
      expect(new Date(filas[0].llegada as Date).getTime()).toBe(
        new Date(filas[0].salida as Date).getTime() + 45 * 60_000,
      );
      expect(new Date(v.llegada.instante).getTime()).toBe(
        new Date(v.salida.instante).getTime() + 45 * 60_000,
      );
    });

    it('B1.2: crea 150 sillas DISPONIBLE (25 primera) en nacional y 250 (50 primera) en internacional', async () => {
      const nacional = (await programar(await cuerpoValido()).expect(201))
        .body as RespuestaVuelo;
      const internacional = (
        await programar(
          await cuerpoValido({
            tipo: 'INTERNACIONAL',
            idOrigen: await idCiudad('Medellín'),
            idDestino: await idCiudad('Londres'),
          }),
        ).expect(201)
      ).body as RespuestaVuelo;
      const casos: [number, number, number][] = [
        [nacional.codigo, 150, 25],
        [internacional.codigo, 250, 50],
      ];
      for (const [codigo, total, primera] of casos) {
        const filas: {
          clase: string;
          n: string;
          estados: string[];
          minimo: number;
          maximo: number;
        }[] = await ds.query(
          `SELECT clase, count(*) AS n, array_agg(DISTINCT estado) AS estados,
                  min(numero) AS minimo, max(numero) AS maximo
           FROM silla WHERE codigo_vuelo = $1 GROUP BY clase ORDER BY clase`,
          [codigo],
        );
        const p = filas.find((f) => f.clase === 'PRIMERA');
        const e = filas.find((f) => f.clase === 'ECONOMICA');
        expect(Number(p?.n)).toBe(primera);
        expect(Number(e?.n)).toBe(total - primera);
        expect([p?.minimo, p?.maximo]).toEqual([1, primera]);
        expect([e?.minimo, e?.maximo]).toEqual([primera + 1, total]);
        expect(p?.estados).toEqual(['DISPONIBLE']);
        expect(e?.estados).toEqual(['DISPONIBLE']);
      }
    });

    it('B0.5: rechaza las rutas que no corresponden al tipo sin crear nada; acepta Pereira-Bogotá, Medellín-Londres y Londres-Medellín', async () => {
      const invalidas: [string, string, string, string][] = [
        ['NACIONAL', 'Pereira', 'Madrid', 'idDestino'],
        ['INTERNACIONAL', 'Bogotá', 'Medellín', 'idDestino'],
        ['INTERNACIONAL', 'Leticia', 'Madrid', 'idOrigen'],
        ['NACIONAL', 'Madrid', 'Londres', 'idDestino'],
        ['INTERNACIONAL', 'Madrid', 'Londres', 'idDestino'],
        ['NACIONAL', 'Bogotá', 'Bogotá', 'idDestino'],
        ['INTERNACIONAL', 'Bogotá', 'Bogotá', 'idDestino'],
      ];
      for (const [tipo, o, d, campo] of invalidas) {
        const r = await programar(
          await cuerpoValido({
            tipo,
            idOrigen: await idCiudad(o),
            idDestino: await idCiudad(d),
          }),
        ).expect(400);
        expect(camposError(r)).toEqual([campo]);
      }
      expect(await contar('vuelo')).toBe(0);
      expect(await contar('silla')).toBe(0);
      expect(await contar('noticia')).toBe(0);
      const validas: [string, string, string][] = [
        ['NACIONAL', 'Pereira', 'Bogotá'],
        ['INTERNACIONAL', 'Medellín', 'Londres'],
        ['INTERNACIONAL', 'Londres', 'Medellín'],
      ];
      for (const [tipo, o, d] of validas) {
        const r = await programar(
          await cuerpoValido({
            tipo,
            idOrigen: await idCiudad(o),
            idDestino: await idCiudad(d),
          }),
        ).expect(201);
        expect((r.body as RespuestaVuelo).tipo).toBe(tipo);
      }
    });

    it('B0.4: sin tipo o con un tipo inválido da 400 en tipo, junto con los demás errores, y no crea nada', async () => {
      const sinTipo: Record<string, string> = await cuerpoValido({
        costoEconomica: '0',
      });
      delete sinTipo.tipo;
      const r1 = await programar(sinTipo).expect(400);
      expect(camposError(r1)).toEqual(['costoEconomica', 'tipo']);
      const r2 = await programar(
        await cuerpoValido({ tipo: 'CARGUERO' }),
      ).expect(400);
      expect(camposError(r2)).toEqual(['tipo']);
      expect(await contar('vuelo')).toBe(0);
    });

    it('B0.6: el tipo guardado es el elegido y la anticipación usa ese tipo', async () => {
      // A 4 h: vale en nacional (3 h) y no en internacional (6 h).
      const cerca = DateTime.now().setZone('America/Bogota').plus({ hours: 4 });
      const horaCerca = {
        fecha: cerca.toFormat('yyyy-MM-dd'),
        hora: cerca.toFormat('HH:mm'),
      };
      const rechazo = await programar(
        await cuerpoValido({
          tipo: 'INTERNACIONAL',
          idOrigen: await idCiudad('Bogotá'),
          idDestino: await idCiudad('Madrid'),
          ...horaCerca,
        }),
      ).expect(400);
      expect(camposError(rechazo)).toEqual(['fecha', 'hora']);
      const nacional = await programar(await cuerpoValido(horaCerca)).expect(
        201,
      );
      const v = nacional.body as RespuestaVuelo;
      const filas: { tipo: string; sillas: string }[] = await ds.query(
        `SELECT v.tipo, (SELECT count(*) FROM silla s WHERE s.codigo_vuelo = v.codigo_vuelo) AS sillas
         FROM vuelo v WHERE v.codigo_vuelo = $1`,
        [v.codigo],
      );
      expect(filas[0].tipo).toBe('NACIONAL');
      expect(Number(filas[0].sillas)).toBe(150);
    });

    it('B1.4: una salida a menos de 3 h o a más de 365 días da error en la fecha', async () => {
      const cerca = DateTime.now().setZone('America/Bogota').plus({ hours: 1 });
      const r1 = await programar(
        await cuerpoValido({
          fecha: cerca.toFormat('yyyy-MM-dd'),
          hora: cerca.toFormat('HH:mm'),
        }),
      ).expect(400);
      expect(camposError(r1)).toEqual(['fecha', 'hora']);
      const r2 = await programar(
        await cuerpoValido({ fecha: fechaEn(400, 'America/Bogota') }),
      ).expect(400);
      expect(camposError(r2)).toEqual(['fecha', 'hora']);
      expect(await contar('vuelo')).toBe(0);
    });

    it('B1.5: a 29 min choca (409 con código, ruta y salida); a 30 min, con CANCELADO o en sentido contrario, se acepta', async () => {
      const base = await cuerpoValido();
      const primero = (await programar(base).expect(201))
        .body as RespuestaVuelo;
      const choque = await programar({ ...base, hora: '10:29' }).expect(409);
      const cuerpo = choque.body as CuerpoError;
      expect(cuerpo.codigo).toBe('CONFLICTO');
      expect(cuerpo.mensaje).toContain(String(primero.codigo));
      expect(cuerpo.mensaje).toContain('Pereira a Bogotá');
      expect(cuerpo.mensaje).toContain(primero.salida.fecha);
      expect(cuerpo.mensaje).toContain('10:00');
      expect(cuerpo.errores?.[0].campo).toBe('hora');
      expect(await contar('vuelo')).toBe(1);

      await programar({ ...base, hora: '10:30' }).expect(201);
      await programar({ ...base, hora: '09:31' }).expect(409);
      // En sentido contrario no choca.
      await programar({
        ...base,
        idOrigen: base.idDestino,
        idDestino: base.idOrigen,
        hora: '10:05',
      }).expect(201);
      // Un CANCELADO no cuenta.
      await ds.query(
        `UPDATE vuelo SET estado = 'CANCELADO' WHERE codigo_vuelo = $1`,
        [primero.codigo],
      );
      await programar({ ...base, hora: '10:00' }).expect(201);
    });

    it('B1.6: dos peticiones simultáneas de la misma ruta a menos de 30 min: solo una crea vuelo', async () => {
      const base = await cuerpoValido();
      const [a, b] = await Promise.all([
        programar({ ...base, hora: '11:00' }),
        programar({ ...base, hora: '11:10' }),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      expect(await contar('vuelo')).toBe(1);
      expect(await contar('noticia')).toBe(1);
    });

    it('B1.7: la salida se guarda en UTC según la zona del origen y se rechaza una hora inexistente', async () => {
      const fecha = fechaEn(120, 'Europe/Madrid');
      const esperado = DateTime.fromISO(`${fecha}T10:30`, {
        zone: 'Europe/Madrid',
      })
        .toUTC()
        .toISO();
      const r = await programar(
        await cuerpoValido({
          tipo: 'INTERNACIONAL',
          idOrigen: await idCiudad('Madrid'),
          idDestino: await idCiudad('Bogotá'),
          fecha,
          hora: '10:30',
        }),
      ).expect(201);
      const v = r.body as RespuestaVuelo;
      expect(v.salida.instante).toBe(esperado);
      expect(v.salida.ciudad).toBe('Madrid');
      expect(v.salida.hora).toBe('10:30');
      const filas: { salida: Date }[] = await ds.query(
        `SELECT salida FROM vuelo WHERE codigo_vuelo = $1`,
        [v.codigo],
      );
      expect(filas[0].salida.toISOString()).toBe(esperado);

      // Hora inexistente: el próximo salto de primavera de Nueva York (02:30 no existe).
      let dia = DateTime.now().setZone('America/New_York').plus({ days: 5 });
      for (let i = 0; i < 400; i++) {
        const prueba = DateTime.fromObject(
          {
            year: dia.year,
            month: dia.month,
            day: dia.day,
            hour: 2,
            minute: 30,
          },
          { zone: 'America/New_York' },
        );
        if (prueba.hour !== 2) {
          break;
        }
        dia = dia.plus({ days: 1 });
      }
      const rr = await programar(
        await cuerpoValido({
          tipo: 'INTERNACIONAL',
          idOrigen: await idCiudad('Nueva York'),
          idDestino: await idCiudad('Bogotá'),
          fecha: dia.toFormat('yyyy-MM-dd'),
          hora: '02:30',
        }),
      ).expect(400);
      expect(camposError(rr)).toEqual(['hora']);
    });

    it('B1.8: costos 0, con centavos, mayores al máximo o primera menor que económica dan error en su campo', async () => {
      const casos: Record<string, string>[] = [
        { costoEconomica: '0' },
        { costoEconomica: '1000.50' },
        { costoEconomica: '100000000' },
        { costoPrimera: 'abc' },
      ];
      for (const extra of casos) {
        const r = await programar(await cuerpoValido(extra)).expect(400);
        expect(camposError(r)).toEqual([Object.keys(extra)[0]]);
      }
      const menor = await programar(
        await cuerpoValido({
          costoEconomica: '500000',
          costoPrimera: '400000',
        }),
      ).expect(400);
      expect(camposError(menor)).toEqual(['costoPrimera']);
      await programar(
        await cuerpoValido({
          costoEconomica: '99999999',
          costoPrimera: '99999999',
        }),
      ).expect(201);
      expect(await contar('vuelo')).toBe(1);
    });

    it('B1.9: GIF, archivo de más de 2 MB y .png falso dan error sin crear nada; una imagen válida queda guardada', async () => {
      const casos: { buffer: Buffer; nombre: string; estado: number }[] = [
        { buffer: GIF, nombre: 'a.gif', estado: 400 },
        {
          buffer: Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]),
          nombre: 'grande.png',
          estado: 413,
        },
        {
          buffer: Buffer.from('esto no es una imagen'),
          nombre: 'falso.png',
          estado: 400,
        },
      ];
      for (const c of casos) {
        const r = await programar(await cuerpoValido(), c).expect(c.estado);
        if (c.estado === 400) {
          expect(camposError(r)).toEqual(['imagen']);
        }
      }
      expect(await contar('vuelo')).toBe(0);
      const r = await programar(await cuerpoValido(), {
        buffer: PNG,
        nombre: 'v.png',
      }).expect(201);
      const v = r.body as RespuestaVuelo;
      expect(v.imagenOmitida).toBe(false);
      const filas: { imagen: string }[] = await ds.query(
        `SELECT imagen FROM vuelo WHERE codigo_vuelo = $1`,
        [v.codigo],
      );
      expect(filas[0].imagen).toMatch(/^vuelos\/[0-9a-f-]{36}\.png$/);
      expect(existsSync(join(CARPETA_UPLOADS, filas[0].imagen))).toBe(true);
      expect(v.imagenUrl).toContain(
        filas[0].imagen.replace('vuelos/', '/archivos/vuelos/'),
      );
    });

    it('B1.10: si el almacenamiento falla el vuelo se crea sin imagen y la respuesta lo indica', async () => {
      jest
        .spyOn(app.get(AlmacenamientoService), 'guardarImagenVuelo')
        .mockRejectedValue(new Error('sin red'));
      const r = await programar(await cuerpoValido(), {
        buffer: PNG,
        nombre: 'v.png',
      }).expect(201);
      const v = r.body as RespuestaVuelo;
      expect(v.imagenOmitida).toBe(true);
      expect(v.imagenUrl).toMatch(/\/recursos\/vuelo-por-defecto\.svg$/);
      const filas: { imagen: string | null }[] = await ds.query(
        `SELECT imagen FROM vuelo WHERE codigo_vuelo = $1`,
        [v.codigo],
      );
      expect(filas[0].imagen).toBeNull();
      expect(await contar('noticia')).toBe(1);
    });

    it('B1.11: sin token 401; cliente, root y administrador pendiente 403, sin crear nada', async () => {
      const campos = await cuerpoValido();
      await http()
        .post('/api/admin/vuelos')
        .field('idOrigen', campos.idOrigen)
        .expect(401);
      const cliente = await crearCuenta(ds);
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      const pendiente = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        estado: EstadoUsuario.PENDIENTE_REGISTRO,
        datosPersonales: false,
      });
      for (const id of [cliente.id, root.id, pendiente.id]) {
        await programar(campos, undefined, firmarToken(id)).expect(403);
      }
      expect(await contar('vuelo')).toBe(0);
    });

    it('HU09-V3: varios campos no válidos se informan a la vez', async () => {
      const r = await programar(
        {
          tipo: 'INTERNACIONAL',
          idOrigen: await idCiudad('Madrid'),
          idDestino: await idCiudad('Londres'),
          fecha: 'ayer',
          hora: '25:00',
          costoEconomica: '0',
          costoPrimera: '',
        },
        { buffer: GIF, nombre: 'a.gif' },
      ).expect(400);
      expect(camposError(r)).toEqual([
        'costoEconomica',
        'costoPrimera',
        'fecha',
        'hora',
        'idDestino',
        'imagen',
      ]);
    });

    it('m6: solo acepta multipart: un JSON válido da 415 y no crea nada', async () => {
      const r = await http()
        .post('/api/admin/vuelos')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send(await cuerpoValido())
        .expect(415);
      expect((r.body as CuerpoError).codigo).toBe(
        'TIPO_CONTENIDO_NO_SOPORTADO',
      );
      expect(await contar('vuelo')).toBe(0);
    });

    it('un campo no declarado se rechaza', async () => {
      await programar(await cuerpoValido({ estado: 'REALIZADO' })).expect(400);
    });
  });

  describe('Noticia y correo (B2)', () => {
    it('B2.1: crea una sola noticia VUELO con ruta, salida con zona y desde', async () => {
      const r = await programar(await cuerpoValido()).expect(201);
      const v = r.body as RespuestaVuelo;
      const filas: {
        tipo: string;
        titulo: string;
        contenido: string;
        codigo_vuelo: number;
      }[] = await ds.query(`SELECT * FROM noticia`);
      expect(filas).toHaveLength(1);
      expect(filas[0]).toMatchObject({
        tipo: 'VUELO',
        titulo: 'Pereira → Bogotá',
        codigo_vuelo: v.codigo,
        contenido: `Sale el ${v.salida.fecha} a las 10:00 · Pereira, UTC-5\nDesde $ 250.000`,
      });
    });

    it('B2.2: si falla el guardado de la noticia no queda vuelo, sillas ni noticia, ni sale correo ni queda imagen', async () => {
      jest
        .spyOn(app.get(NoticiasService), 'publicarVuelo')
        .mockRejectedValue(new Error('falla'));
      let clave = '';
      const original = app
        .get(AlmacenamientoService)
        .guardarImagenVuelo.bind(app.get(AlmacenamientoService));
      jest
        .spyOn(app.get(AlmacenamientoService), 'guardarImagenVuelo')
        .mockImplementation(async (archivo) => {
          const r = await original(archivo);
          clave = r.clave;
          return r;
        });
      await crearCuenta(ds, { suscrito: true });
      await programar(await cuerpoValido(), {
        buffer: PNG,
        nombre: 'v.png',
      }).expect(500);
      expect(await contar('vuelo')).toBe(0);
      expect(await contar('silla')).toBe(0);
      expect(await contar('noticia')).toBe(0);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
      expect(clave).not.toBe('');
      expect(existsSync(join(CARPETA_UPLOADS, clave))).toBe(false);
    });

    it('B2.3: solo los clientes ACTIVO suscritos reciben correo, uno cada uno', async () => {
      const a = await crearCuenta(ds, { suscrito: true });
      const b = await crearCuenta(ds, { suscrito: true });
      await crearCuenta(ds, { suscrito: false });
      await crearCuenta(ds, {
        suscrito: true,
        estado: EstadoUsuario.BLOQUEADO,
      });
      await crearCuenta(ds, {
        suscrito: true,
        estado: EstadoUsuario.DESACTIVADO,
      });
      await crearCuenta(ds, { suscrito: true, eliminado: true });
      await programar(await cuerpoValido()).expect(201);
      await correo.esperarPendientes();
      const enviados = correo
        .correosEnMemoria()
        .map((c) => c.para)
        .sort();
      expect(enviados).toEqual([a.correo, b.correo].sort());
    });

    it('B2.4: el correo trae título, ruta, fecha con zona y los enlaces a /vuelos/:codigo y /perfil', async () => {
      await crearCuenta(ds, { suscrito: true });
      const r = await programar(await cuerpoValido()).expect(201);
      const v = r.body as RespuestaVuelo;
      await correo.esperarPendientes();
      const [c] = correo.correosEnMemoria();
      expect(c.asunto).toBe('Nuevo vuelo: Pereira → Bogotá');
      expect(c.html).toContain('Pereira → Bogotá');
      expect(c.html).toContain(
        `${v.salida.fecha} a las 10:00 · Pereira, UTC-5`,
      );
      expect(c.html).toContain(`http://localhost:4200/vuelos/${v.codigo}`);
      expect(c.html).toContain('http://localhost:4200/perfil');
    });

    it('B2.5: un fallo de envío no cambia la respuesta ni la noticia', async () => {
      await crearCuenta(ds, { suscrito: true });
      jest.spyOn(correo, 'enviar').mockImplementation(() => {
        throw new Error('Brevo caído');
      });
      await programar(await cuerpoValido()).expect(201);
      expect(await contar('noticia')).toBe(1);
    });
  });
});
