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
import { siguienteCodigoReserva } from '../src/reservas/codigo-reserva';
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

interface Cancelado {
  codigo: number;
  estado: string;
  version: number;
  promocionesDesactivadas: number;
}

describe('Cancelar vuelo (e2e, HU-11)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tokenAdmin: string;
  let correo: CorreoService;

  const http = () => request(app.getHttpServer());
  const cancelar = (
    codigo: number | string,
    cuerpo: Record<string, unknown> | undefined,
    token = tokenAdmin,
  ) => {
    const r = http()
      .post(`/api/admin/vuelos/${codigo}/cancelar`)
      .set('Authorization', `Bearer ${token}`);
    return cuerpo === undefined ? r : r.send(cuerpo);
  };
  const fila = async (codigo: number): Promise<Record<string, unknown>> => {
    const filas: Record<string, unknown>[] = await ds.query(
      `SELECT * FROM vuelo WHERE codigo_vuelo = $1`,
      [codigo],
    );
    return filas[0];
  };
  const contar = async (tabla: string): Promise<number> => {
    const filas: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM ${tabla}`,
    );
    return Number(filas[0].n);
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

  it('B2.1: cancela un vuelo sin ventas: CANCELADO, version +1, sillas intactas, promociones desactivadas, sin noticia nueva ni correo', async () => {
    const v = await crearVuelo(ds, { salida: enDias(5) });
    await ds.query(
      `INSERT INTO silla (codigo_vuelo, numero, clase)
       SELECT $1, n, 'ECONOMICA' FROM generate_series(1, 5) n`,
      [v.codigo],
    );
    await crearNoticia(ds, { codigoVuelo: v.codigo });
    await crearPromocion(ds, v.codigo, 10);
    await crearPromocion(ds, v.codigo, 20);
    await crearPromocion(ds, v.codigo, 30, false);
    const r = await cancelar(v.codigo, { version: 1 }).expect(200);
    expect(r.body as Cancelado).toEqual({
      codigo: v.codigo,
      estado: 'CANCELADO',
      version: 2,
      promocionesDesactivadas: 2,
    });
    expect(await fila(v.codigo)).toMatchObject({
      estado: 'CANCELADO',
      version: 2,
    });
    expect(await contar('silla')).toBe(5);
    expect(await contar('noticia')).toBe(1);
    const activas: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM promocion WHERE activa`,
    );
    expect(Number(activas[0].n)).toBe(0);
    await correo.esperarPendientes();
    expect(correo.correosEnMemoria()).toHaveLength(0);
  });

  it('promocionesDesactivadas cuenta solo las que estaban activas: 0, 1 y (1 desactivada + 1 activa) = 1', async () => {
    const sin = await crearVuelo(ds, { salida: enDias(5) });
    const una = await crearVuelo(ds, { salida: enDias(6) });
    await crearPromocion(ds, una.codigo, 10);
    const mixta = await crearVuelo(ds, { salida: enDias(7) });
    await crearPromocion(ds, mixta.codigo, 10, false);
    await crearPromocion(ds, mixta.codigo, 20);
    for (const [v, esperado] of [
      [sin, 0],
      [una, 1],
      [mixta, 1],
    ] as const) {
      const r = await cancelar(v.codigo, { version: 1 }).expect(200);
      expect((r.body as Cancelado).promocionesDesactivadas).toBe(esperado);
    }
  });

  it('B2.2: tras cancelar no aparece en inicio ni en noticias; la ficha lo muestra CANCELADO y la lista también', async () => {
    const v = await crearVuelo(ds, { salida: enDias(5) });
    await crearNoticia(ds, { codigoVuelo: v.codigo });
    const antes = await http().get('/api/vuelos/destacados').expect(200);
    expect((antes.body as { codigo: number }[]).map((x) => x.codigo)).toEqual([
      v.codigo,
    ]);
    await cancelar(v.codigo, { version: 1 }).expect(200);
    const inicio = await http().get('/api/vuelos/destacados').expect(200);
    expect(inicio.body).toEqual([]);
    const noticias = await http().get('/api/noticias').expect(200);
    expect((noticias.body as { elementos: unknown[] }).elementos).toEqual([]);
    const ficha = await http().get(`/api/vuelos/${v.codigo}`).expect(200);
    expect(ficha.body).toMatchObject({ estado: 'CANCELADO' });
    const lista = await http()
      .get('/api/admin/vuelos')
      .query({ estado: 'CANCELADO' })
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .expect(200);
    expect(
      (lista.body as { elementos: { codigo: number; estado: string }[] })
        .elementos,
    ).toMatchObject([{ codigo: v.codigo, estado: 'CANCELADO' }]);
  });

  it('B2.3: con PAGADA o RESERVADA vigente se rechaza y no cambia nada; con reservas que no cuentan se cancela', async () => {
    const cliente = await crearCliente(ds);
    for (const [estado, venc] of [
      [EstadoReserva.PAGADA, undefined],
      [EstadoReserva.RESERVADA, enDias(1)],
    ] as [EstadoReserva, Date | undefined][]) {
      const v = await crearVuelo(ds, { salida: enDias(5) });
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: cliente,
        estado,
        fechaVencimiento: venc,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const r = await cancelar(v.codigo, { version: 1 }).expect(409);
      expect(codigoError(r)).toBe('VUELO_CON_VENTAS');
      expect((r.body as CuerpoError).mensaje).toBe(
        'Este vuelo tiene ventas o reservas vigentes. Usa «Cancelar por fuerza mayor».',
      );
      expect(await fila(v.codigo)).toMatchObject({
        estado: 'PROGRAMADO',
        version: 1,
      });
    }
    const libre = await crearVuelo(ds, { salida: enDias(6) });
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
    await cancelar(libre.codigo, { version: 1 }).expect(200);
  });

  it('B2.4: una venta que se confirma mientras se procesa la cancelación gana: 409 y el vuelo sigue PROGRAMADO', async () => {
    const v = await crearVuelo(ds, { salida: enDias(5) });
    const cliente = await crearCliente(ds);
    const viajero = await crearViajero(ds);
    const qr = ds.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      // La transacción de prueba retiene la fila antes de que llegue la cancelación.
      await qr.query(`SELECT 1 FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE`, [
        v.codigo,
      ]);
      const pendiente = cancelar(v.codigo, { version: 1 }).then((r) => r);
      // Da tiempo a que la cancelación llegue y espere el bloqueo.
      await new Promise((resolve) => setTimeout(resolve, 600));
      const codigoReserva = await siguienteCodigoReserva(qr.manager);
      const reserva = (await qr.query(
        `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, estado, fecha_pago)
         VALUES ($1, $2, $3, 'PAGADA', now()) RETURNING id_reserva`,
        [codigoReserva, cliente, v.codigo],
      )) as { id_reserva: string }[];
      await qr.query(
        `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
         VALUES ($1, $2, 'ECONOMICA', 100000, 0)`,
        [reserva[0].id_reserva, viajero],
      );
      await qr.commitTransaction();
      const r = await pendiente;
      expect(r.status).toBe(409);
      expect(codigoError(r)).toBe('VUELO_CON_VENTAS');
    } catch (error) {
      if (qr.isTransactionActive) {
        await qr.rollbackTransaction();
      }
      throw error;
    } finally {
      await qr.release();
    }
    expect(await fila(v.codigo)).toMatchObject({
      estado: 'PROGRAMADO',
      version: 1,
    });
  });

  it('B2.5 y V4: REALIZADO, CANCELADO y PROGRAMADO con salida pasada dan 409 VUELO_NO_EDITABLE sin cambios', async () => {
    const casos = [
      await crearVuelo(ds, {
        salida: enDias(5),
        estado: EstadoVuelo.REALIZADO,
      }),
      await crearVuelo(ds, {
        salida: enDias(6),
        estado: EstadoVuelo.CANCELADO,
      }),
      await crearVuelo(ds, { salida: new Date(Date.now() - HORA_MS) }),
    ];
    for (const { codigo } of casos) {
      const r = await cancelar(codigo, { version: 1 }).expect(409);
      expect(codigoError(r)).toBe('VUELO_NO_EDITABLE');
      expect((await fila(codigo)).version).toBe(1);
    }
    expect((await fila(casos[2].codigo)).estado).toBe('PROGRAMADO');
  });

  it('B2.5: código inexistente o mal formado 404; sin token 401; cliente, root y pendiente 403', async () => {
    await cancelar(999999, { version: 1 }).expect(404);
    await cancelar('abc', { version: 1 }).expect(404);
    const v = await crearVuelo(ds, { salida: enDias(5) });
    await http().post(`/api/admin/vuelos/${v.codigo}/cancelar`).expect(401);
    const cliente = await crearCuenta(ds);
    const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
    const pendiente = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      estado: EstadoUsuario.PENDIENTE_REGISTRO,
      datosPersonales: false,
    });
    for (const id of [cliente.id, root.id, pendiente.id]) {
      await cancelar(v.codigo, { version: 1 }, firmarToken(id)).expect(403);
      await http()
        .get(`/api/admin/vuelos/${v.codigo}/ventas`)
        .set('Authorization', `Bearer ${firmarToken(id)}`)
        .expect(403);
    }
    expect((await fila(v.codigo)).estado).toBe('PROGRAMADO');
  });

  it('B2.7: con una versión vieja da VUELO_MODIFICADO y no cancela; una versión ausente o inválida da 400 en version', async () => {
    const v = await crearVuelo(ds, { salida: enDias(5) });
    await ds.query(`UPDATE vuelo SET version = 2 WHERE codigo_vuelo = $1`, [
      v.codigo,
    ]);
    const r = await cancelar(v.codigo, { version: 1 }).expect(409);
    expect(codigoError(r)).toBe('VUELO_MODIFICADO');
    expect(await fila(v.codigo)).toMatchObject({
      estado: 'PROGRAMADO',
      version: 2,
    });
    for (const cuerpo of [
      {},
      { version: 0 },
      { version: '2' },
      { version: 1.5 },
    ]) {
      const mala = await cancelar(v.codigo, cuerpo).expect(400);
      expect(
        ((mala.body as CuerpoError).errores ?? []).map((e) => e.campo),
      ).toEqual(['version']);
    }
    await cancelar(v.codigo, { version: 2 }).expect(200);
  });

  it('dos cancelaciones con la misma versión: una gana y la otra recibe 409', async () => {
    const v = await crearVuelo(ds, { salida: enDias(5) });
    const [a, b] = await Promise.all([
      cancelar(v.codigo, { version: 1 }),
      cancelar(v.codigo, { version: 1 }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await fila(v.codigo)).toMatchObject({
      estado: 'CANCELADO',
      version: 2,
    });
  });

  describe('GET /api/admin/vuelos/:codigo/ventas', () => {
    it('cuenta los tiquetes de reservas PAGADA y las reservas RESERVADA vigentes', async () => {
      const v = await crearVuelo(ds, { salida: enDias(5) });
      const cliente = await crearCliente(ds);
      const base = { codigoVuelo: v.codigo, idCliente: cliente };
      await crearReserva(ds, {
        ...base,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.PRIMERA }],
      });
      await crearReserva(ds, {
        ...base,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      await crearReserva(ds, {
        ...base,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enDias(1),
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
      });
      // No cuentan.
      await crearReserva(ds, {
        ...base,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: new Date(Date.now() - HORA_MS),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      await crearReserva(ds, {
        ...base,
        estado: EstadoReserva.EN_CARRITO,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const r = await http()
        .get(`/api/admin/vuelos/${v.codigo}/ventas`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(200);
      expect(r.body).toEqual({
        tiquetesPagados: 3,
        reservasSinPagar: 1,
        reservasPagadas: 2,
        sinVentana: false,
      });
    });

    it('un vuelo sin ventas da ceros y uno inexistente 404', async () => {
      const v = await crearVuelo(ds, { salida: enDias(5) });
      const r = await http()
        .get(`/api/admin/vuelos/${v.codigo}/ventas`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(200);
      expect(r.body).toEqual({
        tiquetesPagados: 0,
        reservasSinPagar: 0,
        reservasPagadas: 0,
        sinVentana: false,
      });
      await http()
        .get('/api/admin/vuelos/999999/ventas')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(404);
    });
  });
});
