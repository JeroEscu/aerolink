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
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreoService } from '../src/correo/correo.service';
import { DisponibilidadService } from '../src/vuelos/disponibilidad.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearCliente,
  crearNoticia,
  crearPromocion,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(32)]);
const ZONA = 'America/Bogota';
const HORA_MS = 3_600_000;

/** Salida a las `hora` de Bogotá, dentro de `dias` días (exacta al minuto). */
const salidaEn = (dias: number, hora = '10:00'): Date =>
  DateTime.fromISO(
    `${DateTime.now().setZone(ZONA).plus({ days: dias }).toFormat('yyyy-MM-dd')}T${hora}`,
    { zone: ZONA },
  ).toJSDate();
const fechaEn = (dias: number) =>
  DateTime.now().setZone(ZONA).plus({ days: dias }).toFormat('yyyy-MM-dd');

interface Datos {
  salida: { instante: string; fecha: string; hora: string };
  llegada: { instante: string; hora: string };
  costoEconomica: number;
  costoPrimera: number;
  imagenUrl: string;
}
interface Editado {
  codigo: number;
  version: number;
  duracionMinutos: number;
  antes: Datos;
  ahora: Datos;
  imagenOmitida: boolean;
}
interface Edicion {
  codigo: number;
  estado: string;
  fecha: string;
  hora: string;
  version: number;
  modo: string;
  tieneImagen: boolean;
  costoEconomica: number;
}

describe('Editar vuelo (e2e, HU-10)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tokenAdmin: string;
  let correo: CorreoService;
  let almacenamiento: AlmacenamientoService;

  const http = () => request(app.getHttpServer());

  const editar = (
    codigo: number | string,
    campos: Record<string, string>,
    imagen?: { buffer: Buffer; nombre: string },
    token = tokenAdmin,
  ) => {
    let r = http()
      .patch(`/api/admin/vuelos/${codigo}`)
      .set('Authorization', `Bearer ${token}`);
    for (const [k, v] of Object.entries(campos)) {
      r = r.field(k, v);
    }
    if (imagen) {
      r = r.attach('imagen', imagen.buffer, imagen.nombre);
    }
    return r;
  };

  const obtener = (codigo: number | string, token = tokenAdmin) =>
    http()
      .get(`/api/admin/vuelos/${codigo}`)
      .set('Authorization', `Bearer ${token}`);

  const fila = async (codigo: number): Promise<Record<string, unknown>> => {
    const filas: Record<string, unknown>[] = await ds.query(
      `SELECT * FROM vuelo WHERE codigo_vuelo = $1`,
      [codigo],
    );
    return filas[0];
  };

  const camposError = (r: { body: unknown }) =>
    ((r.body as CuerpoError).errores ?? []).map((e) => e.campo).sort();

  /** Guarda una imagen real en el almacenamiento y devuelve su clave. */
  const imagenGuardada = async (): Promise<string> =>
    (await almacenamiento.guardarImagenVuelo({ buffer: PNG, size: PNG.length }))
      .clave;

  const borrarImagenes = async () => {
    const filas: { imagen: string }[] = await ds.query(
      `SELECT imagen FROM vuelo WHERE imagen IS NOT NULL`,
    );
    for (const f of filas) {
      await almacenamiento.borrarImagenVuelo(f.imagen);
    }
  };

  const existe = (clave: string) => existsSync(join(CARPETA_UPLOADS, clave));

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
    almacenamiento = app.get(AlmacenamientoService);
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

  describe('GET /api/admin/vuelos/:codigo', () => {
    it('devuelve fecha y hora del origen, versión y modo DATOS', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      const r = await obtener(v.codigo).expect(200);
      expect(r.body).toMatchObject({
        codigo: v.codigo,
        estado: 'PROGRAMADO',
        tipo: 'NACIONAL',
        origen: 'Pereira',
        destino: 'Bogotá',
        fecha: fechaEn(10),
        hora: '10:00',
        duracionMinutos: 45,
        tieneImagen: false,
        version: 1,
        modo: 'DATOS',
      });
      const cuerpo = r.body as {
        imagenUrl: string;
        imagenPredeterminadaUrl: string;
      };
      expect(cuerpo.imagenUrl).toMatch(
        /\/predeterminadas\/ciudades\/bogota\.png$/,
      );
      expect(cuerpo.imagenPredeterminadaUrl).toBe(cuerpo.imagenUrl);
      expect(r.body).not.toHaveProperty('puerta');
    });

    it('B1.4/B1.5: modo CON_VENTAS con ventas vigentes y LECTURA si no es PROGRAMADO o la salida pasó', async () => {
      const conVentas = await crearVuelo(ds, { salida: salidaEn(10) });
      await crearReserva(ds, {
        codigoVuelo: conVentas.codigo,
        idCliente: await crearCliente(ds),
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      expect(((await obtener(conVentas.codigo)).body as Edicion).modo).toBe(
        'CON_VENTAS',
      );
      const cancelado = await crearVuelo(ds, {
        salida: salidaEn(11),
        estado: EstadoVuelo.CANCELADO,
      });
      const pasado = await crearVuelo(ds, {
        salida: new Date(Date.now() - HORA_MS),
      });
      for (const codigo of [cancelado.codigo, pasado.codigo]) {
        expect(((await obtener(codigo)).body as Edicion).modo).toBe('LECTURA');
      }
      expect(((await obtener(pasado.codigo)).body as Edicion).estado).toBe(
        'REALIZADO',
      );
    });

    it('un código inexistente o mal formado da 404', async () => {
      await obtener(999999).expect(404);
      await obtener('abc').expect(404);
      await obtener('12345678901').expect(404);
    });

    it('sin token 401; cliente, root y administrador pendiente 403', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      await http().get(`/api/admin/vuelos/${v.codigo}`).expect(401);
      const cliente = await crearCuenta(ds);
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      const pendiente = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        estado: EstadoUsuario.PENDIENTE_REGISTRO,
        datosPersonales: false,
      });
      for (const id of [cliente.id, root.id, pendiente.id]) {
        await obtener(v.codigo, firmarToken(id)).expect(403);
        await editar(
          v.codigo,
          { version: '1' },
          undefined,
          firmarToken(id),
        ).expect(403);
      }
      await http().patch(`/api/admin/vuelos/${v.codigo}`).expect(401);
    });

    it('la ruta fija calculo no se confunde con :codigo', async () => {
      const r = await http()
        .get('/api/admin/vuelos/calculo')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(400);
      expect(camposError(r)).toContain('tipo');
    });
  });

  describe('PATCH /api/admin/vuelos/:codigo', () => {
    it('B1.1: cambia todo, sube la versión, recalcula la llegada, actualiza la noticia sin correo y conserva las promociones', async () => {
      const claveVieja = await imagenGuardada();
      const v = await crearVuelo(ds, {
        salida: salidaEn(10),
        imagen: claveVieja,
      });
      const idNoticia = await crearNoticia(ds, {
        codigoVuelo: v.codigo,
        fecha: new Date('2026-01-01T00:00:00Z'),
      });
      const idPromo = await crearPromocion(ds, v.codigo, 25);
      const r = await editar(
        v.codigo,
        {
          version: '1',
          fecha: fechaEn(12),
          hora: '11:30',
          costoEconomica: '220000',
          costoPrimera: '500000',
        },
        { buffer: PNG, nombre: 'nueva.png' },
      ).expect(200);
      const cuerpo = r.body as Editado;
      expect(cuerpo).toMatchObject({
        codigo: v.codigo,
        version: 2,
        duracionMinutos: 45,
        imagenOmitida: false,
      });
      expect(cuerpo.ahora).not.toHaveProperty('puerta');
      expect(cuerpo.ahora.salida.hora).toBe('11:30');
      expect(cuerpo.ahora.llegada.hora).toBe('12:15');
      expect(cuerpo.antes.costoEconomica).toBe(100000);
      expect(cuerpo.ahora.costoEconomica).toBe(220000);

      const bd = await fila(v.codigo);
      expect(bd).toMatchObject({
        version: 2,
        duracion_minutos: 45,
      });
      expect(Number(bd.costo_economica)).toBe(220000);
      expect(Number(bd.costo_primera)).toBe(500000);
      const salida = (bd.salida as Date).getTime();
      expect(salida).toBe(salidaEn(12, '11:30').getTime());
      expect((bd.llegada as Date).getTime()).toBe(salida + 45 * 60_000);
      expect(bd.imagen).not.toBe(claveVieja);
      expect(existe(bd.imagen as string)).toBe(true);
      expect(existe(claveVieja)).toBe(false);

      const noticias: Record<string, unknown>[] = await ds.query(
        `SELECT * FROM noticia`,
      );
      expect(noticias).toHaveLength(1);
      expect(noticias[0]).toMatchObject({ id_noticia: idNoticia });
      expect(noticias[0].contenido).toContain('11:30');
      expect(noticias[0].contenido).toContain('Desde $220.000');
      expect((noticias[0].fecha_publicacion as Date).toISOString()).toBe(
        '2026-01-01T00:00:00.000Z',
      );
      const promos: { id_promocion: string; activa: boolean }[] =
        await ds.query(`SELECT id_promocion, activa FROM promocion`);
      expect(promos).toEqual([{ id_promocion: idPromo, activa: true }]);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('B1.2: anticipación (3 h nacional, 6 h internacional), 365 días y choque; el propio vuelo y los CANCELADO no chocan', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      const cerca = DateTime.now().setZone(ZONA).plus({ hours: 2 });
      const r1 = await editar(v.codigo, {
        version: '1',
        fecha: cerca.toFormat('yyyy-MM-dd'),
        hora: cerca.toFormat('HH:mm'),
      }).expect(400);
      expect(camposError(r1)).toEqual(['fecha', 'hora']);
      const r2 = await editar(v.codigo, {
        version: '1',
        fecha: fechaEn(400),
        hora: '10:00',
      }).expect(400);
      expect(camposError(r2)).toEqual(['fecha', 'hora']);

      const otro = await crearVuelo(ds, { salida: salidaEn(12, '10:00') });
      const choque = await editar(v.codigo, {
        version: '1',
        fecha: fechaEn(12),
        hora: '10:20',
      }).expect(409);
      expect((choque.body as CuerpoError).codigo).toBe('CONFLICTO');
      expect((choque.body as CuerpoError).mensaje).toContain(
        String(otro.codigo),
      );
      expect((await fila(v.codigo)).version).toBe(1);

      // Un CANCELADO no cuenta; el propio vuelo tampoco (mover 10 minutos).
      await ds.query(
        `UPDATE vuelo SET estado = 'CANCELADO' WHERE codigo_vuelo = $1`,
        [otro.codigo],
      );
      await editar(v.codigo, {
        version: '1',
        fecha: fechaEn(12),
        hora: '10:20',
      }).expect(200);
      await editar(v.codigo, {
        version: '2',
        fecha: fechaEn(12),
        hora: '10:25',
      }).expect(200);
    });

    it('B1.2: internacional exige 6 h y si la salida no cambia no se revalida', async () => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Madrid',
        salida: new Date(Date.now() + 4 * HORA_MS),
      });
      const cerca = DateTime.now().setZone(ZONA).plus({ hours: 5 });
      const r = await editar(v.codigo, {
        version: '1',
        fecha: cerca.toFormat('yyyy-MM-dd'),
        hora: cerca.toFormat('HH:mm'),
      }).expect(400);
      expect(camposError(r)).toEqual(['fecha', 'hora']);
      // Solo la primera clase: la salida (a 4 h) no se revalida.
      await editar(v.codigo, { version: '1', costoPrimera: '250000' }).expect(
        200,
      );
    });

    it('B1.3: todos los errores de campo a la vez y no cambia nada', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      const antes = await fila(v.codigo);
      const r = await editar(
        v.codigo,
        {
          version: '1',
          fecha: fechaEn(12),
          costoEconomica: '0',
          costoPrimera: '10.5',
        },
        { buffer: GIF, nombre: 'a.gif' },
      ).expect(400);
      expect(camposError(r)).toEqual([
        'costoEconomica',
        'costoPrimera',
        'hora',
        'imagen',
      ]);
      expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
      const mayor = await editar(v.codigo, {
        version: '1',
        costoEconomica: '100000000',
      }).expect(400);
      expect(camposError(mayor)).toEqual(['costoEconomica']);
      // Primera menor que la económica final (100000 guardada).
      const menor = await editar(v.codigo, {
        version: '1',
        costoPrimera: '50000',
      }).expect(400);
      expect(camposError(menor)).toEqual(['costoPrimera']);
      expect(await fila(v.codigo)).toEqual(antes);
    });

    it('HU10-V6: la anticipación se informa junto con los costos en un solo 400', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      const cerca = DateTime.now().setZone(ZONA).plus({ hours: 1 });
      const r = await editar(v.codigo, {
        version: '1',
        fecha: cerca.toFormat('yyyy-MM-dd'),
        hora: cerca.toFormat('HH:mm'),
        costoEconomica: '300000',
        costoPrimera: '200000',
      }).expect(400);
      expect(camposError(r)).toEqual(['costoPrimera', 'fecha', 'hora']);
      expect((await fila(v.codigo)).version).toBe(1);
    });

    it('B1.4 y E2: con ventas vigentes cualquier cambio da 409 VUELO_CON_VENTAS con el texto nuevo y la versión no cambia; sin venta efectiva se edita normal', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      const cliente = await crearCliente(ds);
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: cliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: new Date(Date.now() + 24 * HORA_MS),
        tiquetes: [{ clase: Clase.PRIMERA }],
      });
      const intentos: [Record<string, string>, boolean][] = [
        [{ costoEconomica: '110000' }, false],
        [{ costoPrimera: '250000' }, false],
        [{ fecha: fechaEn(12), hora: '10:00' }, false],
        [{}, true],
        [{ quitarImagen: 'true' }, false],
      ];
      for (const [campos, conArchivo] of intentos) {
        if (campos.quitarImagen) {
          await ds.query(
            `UPDATE vuelo SET imagen = $1 WHERE codigo_vuelo = $2`,
            [await imagenGuardada(), v.codigo],
          );
        }
        const r = await editar(
          v.codigo,
          { version: '1', ...campos },
          conArchivo ? { buffer: PNG, nombre: 'a.png' } : undefined,
        ).expect(409);
        expect((r.body as CuerpoError).codigo).toBe('VUELO_CON_VENTAS');
        expect((r.body as CuerpoError).mensaje).toBe(
          'Este vuelo tiene ventas o reservas vigentes: ya no se puede editar.',
        );
        expect((await fila(v.codigo)).version).toBe(1);
      }
      // Un cuerpo sin cambios no es una edición.
      await editar(v.codigo, { version: '1', costoEconomica: '100000' }).expect(
        200,
      );
      expect((await fila(v.codigo)).version).toBe(1);

      // Reservas que no cuentan: se edita como sin ventas (V5).
      const libre = await crearVuelo(ds, { salida: salidaEn(11) });
      for (const [estado, venc] of [
        [EstadoReserva.EN_CARRITO, undefined],
        [EstadoReserva.VENCIDA, undefined],
        [EstadoReserva.CANCELADA, undefined],
        [EstadoReserva.RESERVADA, new Date(Date.now() - HORA_MS)],
      ] as [EstadoReserva, Date | undefined][]) {
        await crearReserva(ds, {
          codigoVuelo: libre.codigo,
          idCliente: cliente,
          estado,
          fechaVencimiento: venc,
          tiquetes: [{ clase: Clase.ECONOMICA }],
        });
      }
      await editar(libre.codigo, {
        version: '1',
        costoEconomica: '120000',
      }).expect(200);
    });

    it('B1.5 y V4: REALIZADO, CANCELADO y PROGRAMADO con salida pasada dan 409 VUELO_NO_EDITABLE sin cambiar la versión', async () => {
      const realizado = await crearVuelo(ds, {
        salida: salidaEn(10),
        estado: EstadoVuelo.REALIZADO,
      });
      const cancelado = await crearVuelo(ds, {
        salida: salidaEn(11),
        estado: EstadoVuelo.CANCELADO,
      });
      const pasado = await crearVuelo(ds, {
        salida: new Date(Date.now() - HORA_MS),
      });
      for (const { codigo } of [realizado, cancelado, pasado]) {
        for (const campos of [
          { costoEconomica: '120000' },
          { costoPrimera: '250000' },
        ]) {
          const r = await editar(codigo, { version: '1', ...campos }).expect(
            409,
          );
          expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_EDITABLE');
        }
        expect((await fila(codigo)).version).toBe(1);
      }
    });

    it('B1.6: la segunda escritura con la misma versión da VUELO_MODIFICADO, en secuencia y en paralelo', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      await editar(v.codigo, { version: '1', costoPrimera: '250000' }).expect(
        200,
      );
      const r = await editar(v.codigo, {
        version: '1',
        costoEconomica: '130000',
      }).expect(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_MODIFICADO');
      const solo = await editar(v.codigo, {
        version: '1',
        costoPrimera: '260000',
      }).expect(409);
      expect((solo.body as CuerpoError).codigo).toBe('VUELO_MODIFICADO');
      const bd = await fila(v.codigo);
      expect(bd.version).toBe(2);
      expect(Number(bd.costo_primera)).toBe(250000);

      const w = await crearVuelo(ds, { salida: salidaEn(11) });
      const [a, b] = await Promise.all([
        editar(w.codigo, { version: '1', costoPrimera: '300000' }),
        editar(w.codigo, { version: '1', costoEconomica: '140000' }),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      expect((await fila(w.codigo)).version).toBe(2);
    });

    it('B1.6: una versión ausente o inválida da 400 en version', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      for (const campos of [
        { costoEconomica: '110000' },
        { version: '0', costoEconomica: '110000' },
      ]) {
        const r = await editar(v.codigo, campos).expect(400);
        expect(camposError(r)).toEqual(['version']);
      }
    });

    it('B1.7: tipo, idOrigen, idDestino u otro campo no declarado da 400 y no cambia nada', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      const antes = await fila(v.codigo);
      for (const extra of [
        { tipo: 'INTERNACIONAL' },
        { idOrigen: '11111111-1111-1111-1111-111111111111' },
        { idDestino: '11111111-1111-1111-1111-111111111111' },
        { estado: 'CANCELADO' },
      ]) {
        await editar(v.codigo, {
          version: '1',
          costoEconomica: '110000',
          ...extra,
        }).expect(400);
      }
      expect(await fila(v.codigo)).toEqual(antes);
    });

    it('E2: el campo eliminado en el cuerpo da 400 y no cambia nada', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      const antes = await fila(v.codigo);
      const r = await editar(v.codigo, {
        version: '1',
        // campo eliminado por E2: debe dar 400
        puerta: 'A3',
      }).expect(400);
      expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
      expect(await fila(v.codigo)).toEqual(antes);
    });

    it('E2: una venta entre la lectura y el guardado da 409 VUELO_CON_VENTAS y borra la imagen ya subida', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: await crearCliente(ds),
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      // La lectura previa «no ve» la venta; la transacción sí.
      jest
        .spyOn(app.get(DisponibilidadService), 'tieneVentas')
        .mockResolvedValueOnce(false);
      let clave = '';
      const original = almacenamiento.guardarImagenVuelo.bind(almacenamiento);
      jest
        .spyOn(almacenamiento, 'guardarImagenVuelo')
        .mockImplementation(async (archivo) => {
          const guardada = await original(archivo);
          clave = guardada.clave;
          return guardada;
        });
      const r = await editar(
        v.codigo,
        { version: '1', costoEconomica: '110000' },
        { buffer: PNG, nombre: 'a.png' },
      ).expect(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_CON_VENTAS');
      expect(clave).not.toBe('');
      expect(existe(clave)).toBe(false);
      const bd = await fila(v.codigo);
      expect(bd.version).toBe(1);
      expect(Number(bd.costo_economica)).toBe(100000);
    });

    it('B1.8: quitar la imagen deja NULL y borra el archivo; no se puede quitar y subir a la vez', async () => {
      const clave = await imagenGuardada();
      const v = await crearVuelo(ds, { salida: salidaEn(10), imagen: clave });
      const ambas = await editar(
        v.codigo,
        { version: '1', quitarImagen: 'true' },
        { buffer: PNG, nombre: 'a.png' },
      ).expect(400);
      expect(camposError(ambas)).toEqual(['imagen']);
      expect(existe(clave)).toBe(true);
      const r = await editar(v.codigo, {
        version: '1',
        quitarImagen: 'true',
      }).expect(200);
      expect((r.body as Editado).ahora.imagenUrl).toMatch(
        /\/predeterminadas\/ciudades\/bogota\.png$/,
      );
      expect((await fila(v.codigo)).imagen).toBeNull();
      expect(existe(clave)).toBe(false);
    });

    it('B1.8: si falla el almacenamiento se guardan los demás cambios y se avisa con imagenOmitida', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      jest
        .spyOn(almacenamiento, 'guardarImagenVuelo')
        .mockRejectedValue(new Error('red'));
      const r = await editar(
        v.codigo,
        { version: '1', costoPrimera: '250000' },
        { buffer: PNG, nombre: 'a.png' },
      ).expect(200);
      expect((r.body as Editado).imagenOmitida).toBe(true);
      const bd = await fila(v.codigo);
      expect(bd).toMatchObject({ imagen: null, version: 2 });
      expect(Number(bd.costo_primera)).toBe(250000);
      // Si era el único cambio no se escribe nada.
      const solo = await editar(
        v.codigo,
        { version: '2' },
        { buffer: PNG, nombre: 'a.png' },
      ).expect(200);
      expect(solo.body).toMatchObject({ imagenOmitida: true, version: 2 });
      expect((await fila(v.codigo)).version).toBe(2);
    });

    it('un choque en la transacción borra la imagen nueva ya subida', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      await crearVuelo(ds, { salida: salidaEn(12) });
      let clave = '';
      const original = almacenamiento.guardarImagenVuelo.bind(almacenamiento);
      jest
        .spyOn(almacenamiento, 'guardarImagenVuelo')
        .mockImplementation(async (archivo) => {
          const guardada = await original(archivo);
          clave = guardada.clave;
          return guardada;
        });
      await editar(
        v.codigo,
        { version: '1', fecha: fechaEn(12), hora: '10:10' },
        { buffer: PNG, nombre: 'a.png' },
      ).expect(409);
      expect(clave).not.toBe('');
      expect(existe(clave)).toBe(false);
      expect((await fila(v.codigo)).imagen).toBeNull();
    });

    it('sin cambios responde 200 con antes igual a ahora y la versión intacta', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      const antes = await fila(v.codigo);
      const r = await editar(v.codigo, {
        version: '1',
        fecha: fechaEn(10),
        hora: '10:00',
        costoEconomica: '100000',
        costoPrimera: '200000',
      }).expect(200);
      const cuerpo = r.body as Editado;
      expect(cuerpo.version).toBe(1);
      expect(cuerpo.antes).toEqual(cuerpo.ahora);
      expect(await fila(v.codigo)).toEqual(antes);
    });

    it('cambiar solo la primera clase no toca la noticia', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      await crearNoticia(ds, {
        codigoVuelo: v.codigo,
        contenido: 'texto original',
      });
      await editar(v.codigo, {
        version: '1',
        costoPrimera: '250000',
      }).expect(200);
      const n: { contenido: string }[] = await ds.query(
        `SELECT contenido FROM noticia`,
      );
      expect(n[0].contenido).toBe('texto original');
    });

    it('un código inexistente da 404 y JSON en vez de multipart da 415', async () => {
      await editar(999999, { version: '1' }).expect(404);
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      const r = await http()
        .patch(`/api/admin/vuelos/${v.codigo}`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ version: 1, costoEconomica: 110000 })
        .expect(415);
      expect((r.body as CuerpoError).codigo).toBe(
        'TIPO_CONTENIDO_NO_SOPORTADO',
      );
      expect((await fila(v.codigo)).version).toBe(1);
    });

    it('una imagen de más de 5 MB da 413', async () => {
      const v = await crearVuelo(ds, { salida: salidaEn(10) });
      const grande = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]);
      const r = await editar(
        v.codigo,
        { version: '1' },
        { buffer: grande, nombre: 'grande.png' },
      ).expect(413);
      expect((r.body as CuerpoError).codigo).toBe('CARGA_DEMASIADO_GRANDE');
    });
  });
});
