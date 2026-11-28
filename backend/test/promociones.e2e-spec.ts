import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreoService } from '../src/correo/correo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearCliente,
  crearNoticia,
  crearPromocion,
  crearReserva,
  crearViajero,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const HORA_MS = 3_600_000;
const enDias = (d: number) => new Date(Date.now() + d * 24 * HORA_MS);
const MENSAJE_PORCENTAJE =
  'El porcentaje debe ser un número entero entre 1 y 90.';
const MENSAJE_NO_CREAR =
  'No se puede crear la promoción. El vuelo ya no está PROGRAMADO o su salida ya pasó.';
const MENSAJE_NO_DESACTIVAR =
  'No se puede desactivar la promoción. El vuelo ya no está PROGRAMADO o su salida ya pasó.';

interface Precio {
  porcentaje: number | null;
  ECONOMICA: number;
  PRIMERA: number;
}

interface Creada {
  id: string;
  codigo: number;
  origen: string;
  destino: string;
  salida: { fecha: string; hora: string; ciudad: string; zona: string };
  porcentaje: number;
  costoEconomica: number;
  costoPrimera: number;
  precio: Precio;
  aplica: boolean;
}

interface Promociones {
  codigo: number;
  estado: string;
  tipo: string;
  origen: string;
  destino: string;
  costoEconomica: number;
  costoPrimera: number;
  agotado: boolean;
  precio: Precio | null;
  promociones: {
    id: string;
    porcentaje: number;
    efecto: string;
    fechaCreacion: string;
  }[];
}

interface PaginaNoticias {
  elementos: {
    tipo: string;
    titulo: string;
    codigoVuelo: number;
    origen: string;
    destino: string;
    salida: { fecha: string; hora: string; ciudad: string };
    precio: {
      costo: string;
      precioFinal: string;
      porcentaje: number | null;
    } | null;
  }[];
}

describe('Promociones (e2e, HU-13)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tokenAdmin: string;
  let correo: CorreoService;

  const http = () => request(app.getHttpServer());
  const ruta = (codigo: number | string) =>
    `/api/admin/vuelos/${codigo}/promociones`;
  const obtener = (codigo: number | string, token = tokenAdmin) =>
    http().get(ruta(codigo)).set('Authorization', `Bearer ${token}`);
  const crear = (
    codigo: number | string,
    cuerpo: unknown,
    token = tokenAdmin,
  ) =>
    http()
      .post(ruta(codigo))
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo as object);
  const desactivar = (
    codigo: number | string,
    id: string,
    token = tokenAdmin,
  ) =>
    http()
      .post(`${ruta(codigo)}/${id}/desactivar`)
      .set('Authorization', `Bearer ${token}`);
  const noticias = async () =>
    (await http().get('/api/noticias').expect(200)).body as PaginaNoticias;
  const contar = async (tabla: string): Promise<number> => {
    const filas: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM ${tabla}`,
    );
    return Number(filas[0].n);
  };
  const version = async (codigo: number): Promise<number> => {
    const filas: { version: number }[] = await ds.query(
      `SELECT version FROM vuelo WHERE codigo_vuelo = $1`,
      [codigo],
    );
    return filas[0].version;
  };
  const codigoError = (r: { body: unknown }) => (r.body as CuerpoError).codigo;

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    tokenAdmin = firmarToken(admin.id);
  });

  describe('Criterio 1: crear', () => {
    it('crea la promoción activa y su noticia primera en /noticias, avisa solo a los suscritos ACTIVOS y devuelve los precios finales', async () => {
      const v = await crearVuelo(ds, {
        salida: enDias(3),
        costoEconomica: 210000,
        costoPrimera: 480000,
      });
      const antigua = await crearVuelo(ds, { salida: enDias(4) });
      await crearNoticia(ds, {
        codigoVuelo: antigua.codigo,
        fecha: new Date(Date.now() - 24 * HORA_MS),
      });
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
      const versionAntes = await version(v.codigo);

      const r = await crear(v.codigo, { porcentaje: 25 }).expect(201);
      const c = r.body as Creada;
      expect(c).toMatchObject({
        codigo: v.codigo,
        origen: 'Pereira',
        destino: 'Bogotá',
        porcentaje: 25,
        costoEconomica: 210000,
        costoPrimera: 480000,
        precio: { porcentaje: 25, ECONOMICA: 157500, PRIMERA: 360000 },
        aplica: true,
      });

      const guardada: { activa: boolean; porcentaje_descuento: number }[] =
        await ds.query(
          `SELECT activa, porcentaje_descuento FROM promocion WHERE id_promocion = $1`,
          [c.id],
        );
      expect(guardada).toEqual([{ activa: true, porcentaje_descuento: 25 }]);
      expect(await version(v.codigo)).toBe(versionAntes);

      const pagina = await noticias();
      expect(pagina.elementos[0]).toMatchObject({
        tipo: 'PROMOCION',
        titulo: 'Promoción Pereira → Bogotá',
        codigoVuelo: v.codigo,
        origen: 'Pereira',
        destino: 'Bogotá',
        salida: {
          fecha: c.salida.fecha,
          hora: c.salida.hora,
          ciudad: 'Pereira',
        },
        precio: { costo: '210000', precioFinal: '157500', porcentaje: 25 },
      });
      expect(pagina.elementos[0]).not.toHaveProperty('contenido');

      await correo.esperarPendientes();
      const enviados = correo.correosEnMemoria();
      expect(enviados.map((e) => e.para).sort()).toEqual(
        [a.correo, b.correo].sort(),
      );
      expect(enviados[0].asunto).toBe('Promoción del 25 %: Pereira → Bogotá');
      expect(enviados[0].html).toContain(
        `http://localhost:4200/vuelos/${v.codigo}`,
      );
      expect(enviados[0].html).toContain('http://localhost:4200/perfil');
    });

    it('también se crea con ventas, dentro del cierre de U2 y con otra de mayor porcentaje (aplica: false)', async () => {
      const v = await crearVuelo(ds, { salida: enDias(3) });
      const cliente = await crearCliente(ds);
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: cliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      await crear(v.codigo, { porcentaje: 30 }).expect(201);
      const r = await crear(v.codigo, { porcentaje: 10 }).expect(201);
      expect((r.body as Creada).aplica).toBe(false);
      expect((r.body as Creada).precio.porcentaje).toBe(30);

      const cerca = await crearVuelo(ds, {
        salida: new Date(Date.now() + 30 * 60_000),
      });
      await crear(cerca.codigo, { porcentaje: 5 }).expect(201);
      expect(await contar('promocion')).toBe(3);
    });
  });

  describe('Criterio 2: porcentaje no válido', () => {
    it.each([
      ['vacío', {}],
      ['0', { porcentaje: 0 }],
      ['91', { porcentaje: 91 }],
      ['-5', { porcentaje: -5 }],
      ['12.5', { porcentaje: 12.5 }],
      ['texto "25"', { porcentaje: '25' }],
      ['no numérico', { porcentaje: 'abc' }],
      ['nulo', { porcentaje: null }],
    ])(
      '%s: 400 con el error en el campo, sin promoción, noticia ni correo',
      async (_nombre, cuerpo) => {
        const v = await crearVuelo(ds, { salida: enDias(3) });
        await crearCuenta(ds, { suscrito: true });
        const r = await crear(v.codigo, cuerpo).expect(400);
        const error = r.body as CuerpoError;
        expect(error.codigo).toBe('VALIDACION');
        expect(error.errores).toEqual([
          { campo: 'porcentaje', mensaje: MENSAJE_PORCENTAJE },
        ]);
        await correo.esperarPendientes();
        expect(correo.correosEnMemoria()).toHaveLength(0);
        expect(await contar('promocion')).toBe(0);
        expect(await contar('noticia')).toBe(0);
      },
    );

    it('un campo no declarado da 400', async () => {
      const v = await crearVuelo(ds, { salida: enDias(3) });
      const r = await crear(v.codigo, { porcentaje: 20, version: 1 }).expect(
        400,
      );
      expect(codigoError(r)).toBe('VALIDACION');
      expect(await contar('promocion')).toBe(0);
    });

    it('1 y 90 sí se crean', async () => {
      const v = await crearVuelo(ds, { salida: enDias(3) });
      await crear(v.codigo, { porcentaje: 1 }).expect(201);
      const r = await crear(v.codigo, { porcentaje: 90 }).expect(201);
      expect((r.body as Creada).precio.porcentaje).toBe(90);
    });
  });

  describe('Criterio 3: vuelo que ya no admite promociones y permisos', () => {
    it('REALIZADO, CANCELADO y PROGRAMADO con salida pasada: 409 VUELO_NO_EDITABLE sin crear nada ni avisar', async () => {
      await crearCuenta(ds, { suscrito: true });
      const casos = [
        await crearVuelo(ds, {
          salida: enDias(3),
          estado: EstadoVuelo.REALIZADO,
        }),
        await crearVuelo(ds, {
          salida: enDias(4),
          estado: EstadoVuelo.CANCELADO,
        }),
        await crearVuelo(ds, { salida: new Date(Date.now() - HORA_MS) }),
      ];
      for (const { codigo } of casos) {
        const r = await crear(codigo, { porcentaje: 20 }).expect(409);
        expect(codigoError(r)).toBe('VUELO_NO_EDITABLE');
        expect((r.body as CuerpoError).mensaje).toBe(MENSAJE_NO_CREAR);
      }
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
      expect(await contar('promocion')).toBe(0);
      expect(await contar('noticia')).toBe(0);
    });

    it('código inexistente o no numérico: 404 en los tres endpoints', async () => {
      for (const codigo of ['999999', 'abc', '1.5']) {
        expect(codigoError(await obtener(codigo).expect(404))).toBe(
          'NO_ENCONTRADO',
        );
        await crear(codigo, { porcentaje: 20 }).expect(404);
        await desactivar(codigo, '0f8fad5b-d9cb-469f-a165-70867728950e').expect(
          404,
        );
      }
    });

    it('sin sesión 401; cliente, root y administrador pendiente 403', async () => {
      const v = await crearVuelo(ds, { salida: enDias(3) });
      const id = await crearPromocion(ds, v.codigo, 10);
      await http().get(ruta(v.codigo)).expect(401);
      await http().post(ruta(v.codigo)).send({ porcentaje: 10 }).expect(401);
      await http()
        .post(`${ruta(v.codigo)}/${id}/desactivar`)
        .expect(401);
      const cuentas = [
        await crearCuenta(ds),
        await crearCuenta(ds, { tipo: TipoUsuario.ROOT }),
        await crearCuenta(ds, {
          tipo: TipoUsuario.ADMINISTRADOR,
          estado: EstadoUsuario.PENDIENTE_REGISTRO,
          datosPersonales: false,
        }),
      ];
      for (const { id: idCuenta } of cuentas) {
        const token = firmarToken(idCuenta);
        await obtener(v.codigo, token).expect(403);
        await crear(v.codigo, { porcentaje: 10 }, token).expect(403);
        await desactivar(v.codigo, id, token).expect(403);
      }
      expect(await contar('promocion')).toBe(1);
    });
  });

  describe('Criterio 4: vuelo agotado', () => {
    it('el GET lo marca agotado y la promoción se crea igual', async () => {
      const v = await crearVuelo(ds, { salida: enDias(3) });
      const cliente = await crearCliente(ds);
      const reserva = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: cliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      // Pereira → Bogotá es nacional: 25 de primera y 125 de económica.
      const viajero = await crearViajero(ds);
      await ds.query(
        `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
         SELECT $1, $2, 'ECONOMICA', 100000, 0 FROM generate_series(1, 124)`,
        [reserva.id, viajero],
      );
      await ds.query(
        `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
         SELECT $1, $2, 'PRIMERA', 200000, 0 FROM generate_series(1, 25)`,
        [reserva.id, viajero],
      );
      const antes = (await obtener(v.codigo).expect(200)).body as Promociones;
      expect(antes.agotado).toBe(true);
      await crear(v.codigo, { porcentaje: 15 }).expect(201);
      expect(await contar('promocion')).toBe(1);
    });

    it('con cupo en una clase no está agotado', async () => {
      const v = await crearVuelo(ds, { salida: enDias(3) });
      const r = await obtener(v.codigo).expect(200);
      expect((r.body as Promociones).agotado).toBe(false);
    });
  });

  describe('Criterio 5: precio sin acumular', () => {
    it('con 10 % y 25 % aplica solo 25 %: $157.500 y $360.000', async () => {
      const v = await crearVuelo(ds, {
        salida: enDias(3),
        costoEconomica: 210000,
        costoPrimera: 480000,
      });
      await crear(v.codigo, { porcentaje: 10 }).expect(201);
      await crear(v.codigo, { porcentaje: 25 }).expect(201);
      const r = await obtener(v.codigo).expect(200);
      expect((r.body as Promociones).precio).toEqual({
        porcentaje: 25,
        ECONOMICA: 157500,
        PRIMERA: 360000,
      });
    });

    it('redondea al peso con .5 hacia arriba: 205.001 con 15 % da 174.251 y 1.000.010 con 15 % da 850.009', async () => {
      const a = await crearVuelo(ds, {
        salida: enDias(3),
        costoEconomica: 205001,
        costoPrimera: 1000010,
      });
      const r = await crear(a.codigo, { porcentaje: 15 }).expect(201);
      expect((r.body as Creada).precio).toEqual({
        porcentaje: 15,
        ECONOMICA: 174251,
        PRIMERA: 850009,
      });
    });
  });

  describe('Criterio 6: desactivar', () => {
    it('queda activa = false, su noticia sale de /noticias, el precio pasa a la siguiente y no hay noticia ni correo nuevos', async () => {
      const v = await crearVuelo(ds, {
        salida: enDias(3),
        costoEconomica: 200000,
        costoPrimera: 400000,
      });
      await crearCuenta(ds, { suscrito: true });
      await crear(v.codigo, { porcentaje: 10 }).expect(201);
      const mayor = (await crear(v.codigo, { porcentaje: 40 }).expect(201))
        .body as Creada;
      await correo.esperarPendientes();
      correo.limpiar();
      expect(mayor.precio.porcentaje).toBe(40);
      expect((await noticias()).elementos).toHaveLength(2);
      const versionAntes = await version(v.codigo);

      const r = await desactivar(v.codigo, mayor.id).expect(200);
      expect(r.body).toEqual({
        id: mayor.id,
        codigo: v.codigo,
        precio: { porcentaje: 10, ECONOMICA: 180000, PRIMERA: 360000 },
      });
      const fila: { activa: boolean }[] = await ds.query(
        `SELECT activa FROM promocion WHERE id_promocion = $1`,
        [mayor.id],
      );
      expect(fila[0].activa).toBe(false);
      expect(
        (await noticias()).elementos.map((n) => n.precio?.porcentaje),
      ).toEqual([10]);
      expect(await contar('noticia')).toBe(2);
      expect(await version(v.codigo)).toBe(versionAntes);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);

      const e = await obtener(v.codigo).expect(200);
      expect((e.body as Promociones).precio?.porcentaje).toBe(10);
    });

    it('al desactivar la última, el precio vuelve al costo base', async () => {
      const v = await crearVuelo(ds, {
        salida: enDias(3),
        costoEconomica: 200000,
        costoPrimera: 400000,
      });
      const c = (await crear(v.codigo, { porcentaje: 10 }).expect(201))
        .body as Creada;
      const r = await desactivar(v.codigo, c.id).expect(200);
      expect(r.body).toMatchObject({
        precio: { porcentaje: null, ECONOMICA: 200000, PRIMERA: 400000 },
      });
    });

    it('desactivarla otra vez da 409 PROMOCION_DESACTIVADA sin cambios; no hay forma de reactivarla', async () => {
      const v = await crearVuelo(ds, { salida: enDias(3) });
      const c = (await crear(v.codigo, { porcentaje: 10 }).expect(201))
        .body as Creada;
      await desactivar(v.codigo, c.id).expect(200);
      const r = await desactivar(v.codigo, c.id).expect(409);
      expect(codigoError(r)).toBe('PROMOCION_DESACTIVADA');
      expect((r.body as CuerpoError).mensaje).toBe(
        'Esta promoción ya estaba desactivada.',
      );
      const fila: { activa: boolean }[] = await ds.query(
        `SELECT activa FROM promocion WHERE id_promocion = $1`,
        [c.id],
      );
      expect(fila[0].activa).toBe(false);
      // Crear de nuevo es una promoción distinta, no una reactivación.
      await crear(v.codigo, { porcentaje: 10 }).expect(201);
      expect(await contar('promocion')).toBe(2);
    });

    it('una promoción que no existe, que no es de ese vuelo o un id que no es UUID da 404', async () => {
      const v = await crearVuelo(ds, { salida: enDias(3) });
      const otro = await crearVuelo(ds, { salida: enDias(4) });
      const ajena = await crearPromocion(ds, otro.codigo, 10);
      for (const id of [
        '0f8fad5b-d9cb-469f-a165-70867728950e',
        ajena,
        'no-es-uuid',
      ]) {
        const r = await desactivar(v.codigo, id).expect(404);
        expect((r.body as CuerpoError).mensaje).toBe(
          'No encontramos esa promoción.',
        );
      }
      const fila: { activa: boolean }[] = await ds.query(
        `SELECT activa FROM promocion WHERE id_promocion = $1`,
        [ajena],
      );
      expect(fila[0].activa).toBe(true);
    });

    it('en un vuelo que ya no está efectivamente PROGRAMADO da 409 VUELO_NO_EDITABLE y no cambia la marca', async () => {
      const vencido = await crearVuelo(ds, {
        salida: new Date(Date.now() - HORA_MS),
      });
      const cancelado = await crearVuelo(ds, {
        salida: enDias(3),
        estado: EstadoVuelo.CANCELADO,
      });
      for (const { codigo } of [vencido, cancelado]) {
        const id = await crearPromocion(ds, codigo, 10);
        const r = await desactivar(codigo, id).expect(409);
        expect(codigoError(r)).toBe('VUELO_NO_EDITABLE');
        expect((r.body as CuerpoError).mensaje).toBe(MENSAJE_NO_DESACTIVAR);
      }
      const activas: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM promocion WHERE activa`,
      );
      expect(Number(activas[0].n)).toBe(2);
    });
  });

  describe('Criterio 7: el vuelo deja de estar PROGRAMADO', () => {
    it('cancelado o con la salida pasada (la tarea no corrió): sin precio, sin noticia visible y sin insignia en la lista', async () => {
      const cancelado = await crearVuelo(ds, {
        salida: enDias(3),
        estado: EstadoVuelo.CANCELADO,
      });
      const pasado = await crearVuelo(ds, {
        salida: new Date(Date.now() - HORA_MS),
      });
      for (const { codigo } of [cancelado, pasado]) {
        const id = await crearPromocion(ds, codigo, 30);
        await crearNoticia(ds, {
          codigoVuelo: codigo,
          tipo: 'PROMOCION',
          idPromocion: id,
        });
      }
      expect((await noticias()).elementos).toEqual([]);

      for (const { codigo } of [cancelado, pasado]) {
        const r = await obtener(codigo).expect(200);
        const p = r.body as Promociones;
        expect(p.precio).toBeNull();
        expect(p.agotado).toBe(false);
        expect(p.promociones.map((x) => x.efecto)).toEqual([
          'VUELO_NO_PROGRAMADO',
        ]);
      }
      expect(
        ((await obtener(cancelado.codigo)).body as Promociones).estado,
      ).toBe('CANCELADO');
      expect(((await obtener(pasado.codigo)).body as Promociones).estado).toBe(
        'REALIZADO',
      );

      const lista = await http()
        .get('/api/admin/vuelos')
        .query({ estado: 'CANCELADO' })
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(200);
      expect(
        (lista.body as { elementos: { promocion: number | null }[] }).elementos
          .map((f) => f.promocion)
          .every((p) => p === null),
      ).toBe(true);
    });

    it('cancelar el vuelo por la API apaga la promoción y su noticia', async () => {
      const v = await crearVuelo(ds, { salida: enDias(3) });
      await crear(v.codigo, { porcentaje: 20 }).expect(201);
      expect((await noticias()).elementos).toHaveLength(1);
      await http()
        .post(`/api/admin/vuelos/${v.codigo}/cancelar`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ version: 1 })
        .expect(200);
      expect((await noticias()).elementos).toEqual([]);
      const r = await obtener(v.codigo).expect(200);
      expect((r.body as Promociones).promociones[0].efecto).toBe('DESACTIVADA');
    });
  });

  describe('Criterio 8: promociones del vuelo', () => {
    it('dos activas y dos desactivadas: efectos, orden y precio vigente', async () => {
      const v = await crearVuelo(ds, {
        salida: enDias(3),
        costoEconomica: 210000,
        costoPrimera: 480000,
      });
      const insertar = (porcentaje: number, activa: boolean, fecha: string) =>
        ds.query<{ id_promocion: string }[]>(
          `INSERT INTO promocion (codigo_vuelo, porcentaje_descuento, activa, fecha_creacion)
           VALUES ($1, $2, $3, $4) RETURNING id_promocion`,
          [v.codigo, porcentaje, activa, fecha],
        );
      const d15 = await insertar(15, false, '2026-10-20T16:30:00Z');
      const a5 = await insertar(5, true, '2026-10-18T21:05:00Z');
      const d30 = await insertar(30, false, '2026-10-25T16:30:00Z');
      const a10 = await insertar(10, true, '2026-10-22T14:40:00Z');

      const r = await obtener(v.codigo).expect(200);
      const p = r.body as Promociones;
      expect(p).toMatchObject({
        codigo: v.codigo,
        estado: 'PROGRAMADO',
        tipo: 'NACIONAL',
        origen: 'Pereira',
        destino: 'Bogotá',
        costoEconomica: 210000,
        costoPrimera: 480000,
        agotado: false,
        precio: { porcentaje: 10, ECONOMICA: 189000, PRIMERA: 432000 },
      });
      expect(p.promociones).toEqual([
        {
          id: a10[0].id_promocion,
          porcentaje: 10,
          efecto: 'APLICA',
          fechaCreacion: '22/10/2026 09:40',
        },
        {
          id: a5[0].id_promocion,
          porcentaje: 5,
          efecto: 'SIN_EFECTO',
          fechaCreacion: '18/10/2026 16:05',
        },
        {
          id: d30[0].id_promocion,
          porcentaje: 30,
          efecto: 'DESACTIVADA',
          fechaCreacion: '25/10/2026 11:30',
        },
        {
          id: d15[0].id_promocion,
          porcentaje: 15,
          efecto: 'DESACTIVADA',
          fechaCreacion: '20/10/2026 11:30',
        },
      ]);
    });

    it('sin promociones: lista vacía y precio con porcentaje nulo', async () => {
      const v = await crearVuelo(ds, { salida: enDias(3) });
      const r = await obtener(v.codigo).expect(200);
      expect(r.body).toMatchObject({
        promociones: [],
        precio: { porcentaje: null, ECONOMICA: 100000, PRIMERA: 200000 },
      });
    });

    it('un vuelo REALIZADO es de solo lectura: estado, sin precio y activas «sin efecto»', async () => {
      const v = await crearVuelo(ds, {
        salida: enDias(3),
        estado: EstadoVuelo.REALIZADO,
      });
      await crearPromocion(ds, v.codigo, 10);
      await crearPromocion(ds, v.codigo, 20, false);
      const p = (await obtener(v.codigo).expect(200)).body as Promociones;
      expect(p.estado).toBe('REALIZADO');
      expect(p.precio).toBeNull();
      expect(p.promociones.map((x) => x.efecto)).toEqual([
        'VUELO_NO_PROGRAMADO',
        'DESACTIVADA',
      ]);
    });
  });

  describe('Concurrencia con cancelar', () => {
    it('si otra transacción retiene el vuelo y lo cancela, crear espera y responde 409 sin promoción ni noticia', async () => {
      const v = await crearVuelo(ds, { salida: enDias(5) });
      await crearCuenta(ds, { suscrito: true });
      const qr = ds.createQueryRunner();
      await qr.connect();
      await qr.startTransaction();
      try {
        await qr.query(
          `SELECT 1 FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE`,
          [v.codigo],
        );
        const pendiente = crear(v.codigo, { porcentaje: 20 }).then((r) => r);
        // Da tiempo a que la petición llegue y espere el bloqueo.
        await new Promise((resolve) => setTimeout(resolve, 600));
        await qr.query(
          `UPDATE vuelo SET estado = 'CANCELADO', version = version + 1 WHERE codigo_vuelo = $1`,
          [v.codigo],
        );
        await qr.commitTransaction();
        const r = await pendiente;
        expect(r.status).toBe(409);
        expect(codigoError(r)).toBe('VUELO_NO_EDITABLE');
      } catch (error) {
        if (qr.isTransactionActive) {
          await qr.rollbackTransaction();
        }
        throw error;
      } finally {
        await qr.release();
      }
      expect(await contar('promocion')).toBe(0);
      expect(await contar('noticia')).toBe(0);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('si cancelan el vuelo mientras se desactiva, desactivar responde 409 y la marca no cambia', async () => {
      const v = await crearVuelo(ds, { salida: enDias(5) });
      const id = await crearPromocion(ds, v.codigo, 20);
      const qr = ds.createQueryRunner();
      await qr.connect();
      await qr.startTransaction();
      try {
        await qr.query(
          `SELECT 1 FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE`,
          [v.codigo],
        );
        const pendiente = desactivar(v.codigo, id).then((r) => r);
        await new Promise((resolve) => setTimeout(resolve, 600));
        await qr.query(
          `UPDATE vuelo SET estado = 'CANCELADO' WHERE codigo_vuelo = $1`,
          [v.codigo],
        );
        await qr.commitTransaction();
        const r = await pendiente;
        expect(r.status).toBe(409);
        expect(codigoError(r)).toBe('VUELO_NO_EDITABLE');
      } catch (error) {
        if (qr.isTransactionActive) {
          await qr.rollbackTransaction();
        }
        throw error;
      } finally {
        await qr.release();
      }
      const fila: { activa: boolean }[] = await ds.query(
        `SELECT activa FROM promocion WHERE id_promocion = $1`,
        [id],
      );
      expect(fila[0].activa).toBe(true);
    });
  });
});
