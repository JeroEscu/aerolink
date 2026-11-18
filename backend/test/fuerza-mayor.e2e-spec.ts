import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearNoticia,
  crearPromocion,
  crearReserva,
  crearTarjeta,
  crearViajero,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const HORA_MS = 3_600_000;
const enDias = (d: number) => new Date(Date.now() + d * 24 * HORA_MS);
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

interface Pantalla {
  vuelo: {
    codigo: number;
    origen: string;
    destino: string;
    tipo: string;
    salida: { zona: string; ciudad: string };
    estado: string;
    version: number;
  };
  conteos: {
    tiquetesPagados: number;
    economica: number;
    primera: number;
    reservasConPagados: number;
    reservasSinPagar: number;
  };
  reservas: {
    idReserva: string;
    codigoReserva: string;
    idCliente: string;
    comprador: string;
    incluyeMenor: boolean;
    tiquetes: {
      idTiquete: string;
      clase: string;
      precioPagado: string;
      tarjetaUltimos4: string | null;
      viajero: {
        idViajero: string;
        claveDocumento: string;
        nombres: string;
        apellidos: string;
        menor: boolean;
        edad: number;
      };
    }[];
  }[];
  candidatos: {
    codigo: number;
    accion: string;
    cupos: { ECONOMICA: number; PRIMERA: number };
    origen: string;
    destino: string;
    tipo: string;
  }[];
  ocupacion: {
    idCliente: string;
    codigoVuelo: number;
    tiquetesPagados: number;
  }[];
  documentosActivos: { codigoVuelo: number; claves: string[] }[];
}

describe('Cancelación por fuerza mayor: pantalla (e2e, HU-12, T6)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tokenAdmin: string;

  const http = () => request(app.getHttpServer());
  const obtener = (codigo: number | string, token = tokenAdmin) =>
    http()
      .get(`/api/admin/vuelos/${codigo}/fuerza-mayor`)
      .set('Authorization', `Bearer ${token}`);
  const codigoError = (r: { body: unknown }) => (r.body as CuerpoError).codigo;
  const cliente = async () => (await crearCuenta(ds)).id;

  /** Llena una clase de un vuelo con tiquetes PAGADOS de un comprador de relleno. */
  const llenar = async (codigo: number, clase: Clase, cantidad: number) => {
    const relleno = await cliente();
    const r = await crearReserva(ds, {
      codigoVuelo: codigo,
      idCliente: relleno,
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase }],
    });
    if (cantidad > 1) {
      await ds.query(
        `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
         SELECT $1::uuid, t.id_viajero, $2::varchar, 100000, 0
         FROM tiquete t, generate_series(1, $4::int) WHERE t.id_tiquete = $3::uuid`,
        [r.id, clase, r.idsTiquete[0], cantidad - 1],
      );
    }
  };

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    tokenAdmin = firmarToken(admin.id);
  });

  it('B1.1: trae vuelo, conteos por clase, reservas con tiquetes pagados y sus tarjetas', async () => {
    const v = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(5),
    });
    const c1 = await cliente();
    const c2 = await cliente();
    const tarjeta = await crearTarjeta(ds, c1, 1_000_000);
    const r1 = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c1,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjeta,
      tiquetes: [
        { clase: Clase.ECONOMICA, precioPagado: 157250 },
        { clase: Clase.PRIMERA, precioPagado: 300000 },
      ],
    });
    await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c2,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(10),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const ultimos: { u: string }[] = await ds.query(
      `SELECT right(numero, 4) AS u FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [tarjeta],
    );

    const r = await obtener(v.codigo).expect(200);
    const cuerpo = r.body as Pantalla;
    expect(cuerpo.vuelo).toMatchObject({
      codigo: v.codigo,
      origen: 'Bogotá',
      destino: 'Medellín',
      tipo: 'NACIONAL',
      estado: 'PROGRAMADO',
      version: 1,
      salida: { ciudad: 'Bogotá', zona: 'UTC-5' },
    });
    expect(cuerpo.conteos).toEqual({
      tiquetesPagados: 2,
      economica: 1,
      primera: 1,
      reservasConPagados: 1,
      reservasSinPagar: 1,
    });
    expect(cuerpo.reservas).toHaveLength(1);
    expect(cuerpo.reservas[0]).toMatchObject({
      idReserva: r1.id,
      codigoReserva: r1.codigo,
      idCliente: c1,
      comprador: 'Ana Pérez',
      incluyeMenor: false,
    });
    const tiquetes = cuerpo.reservas[0].tiquetes;
    expect(tiquetes.map((t) => t.precioPagado).sort()).toEqual([
      '157250',
      '300000',
    ]);
    expect(tiquetes.every((t) => t.tarjetaUltimos4 === ultimos[0].u)).toBe(
      true,
    );
    // Sin datos sensibles del comprador.
    // La clave del documento (md5) y la lista de documentos activos solo sirven
    // para comparar (J4): no traen el documento.
    const sinClaves = JSON.stringify(cuerpo).replace(
      /claveDocumento|documentosActivos/g,
      '',
    );
    expect(sinClaves).not.toMatch(/correo|dni|documento/i);
    expect(sinClaves).not.toMatch(/V0000/);
    for (const t of tiquetes) {
      expect(t.viajero.claveDocumento).toMatch(/^[0-9a-f]{32}$/);
    }
  });

  it('B1.1: la reserva con un menor lo marca (adulto en primera y menor de 9 años en económica)', async () => {
    const v = await crearVuelo(ds, { salida: enDias(5) });
    const c = await cliente();
    const hoy = new Date();
    const nacio = `${hoy.getUTCFullYear() - 9}-01-01`;
    const adulto = await crearViajero(ds);
    const menor = await crearViajero(ds, { fechaNacimiento: nacio });
    await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c,
      estado: EstadoReserva.PAGADA,
      idsViajero: [adulto, menor],
      tiquetes: [{ clase: Clase.PRIMERA }, { clase: Clase.ECONOMICA }],
    });
    const r = await obtener(v.codigo).expect(200);
    const reserva = (r.body as Pantalla).reservas[0];
    expect(reserva.incluyeMenor).toBe(true);
    const delMenor = reserva.tiquetes.find(
      (t) => t.viajero.idViajero === menor,
    );
    expect(delMenor?.viajero).toMatchObject({ menor: true, edad: 9 });
    expect(
      reserva.tiquetes.find((t) => t.viajero.idViajero === adulto)?.viajero
        .menor,
    ).toBe(false);
  });

  it('B1.2: candidatos con la acción según la ruta; excluye el cancelado, otros estados, salida pasada y el cierre de U2; cupos por clase', async () => {
    const v = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(5),
    });
    const c = await cliente();
    await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c,
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const igual = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(6),
    });
    const mismoOrigen = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Cartagena',
      salida: enDias(7),
    });
    const internacional = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Miami',
      salida: enDias(8),
    });
    const mismoDestino = await crearVuelo(ds, {
      origen: 'Cali',
      destino: 'Medellín',
      salida: enDias(9),
    });
    const sinCupo = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(10),
    });
    await llenar(sinCupo.codigo, Clase.ECONOMICA, 125);
    await llenar(igual.codigo, Clase.PRIMERA, 3);
    // Excluidos:
    await crearVuelo(ds, {
      origen: 'Medellín',
      destino: 'Bogotá',
      salida: enDias(6),
    }); // ruta inversa
    await crearVuelo(ds, {
      origen: 'Cali',
      destino: 'Cartagena',
      salida: enDias(6),
    }); // nada en común
    await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(6),
      estado: EstadoVuelo.CANCELADO,
    });
    await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(6),
      estado: EstadoVuelo.REALIZADO,
    });
    await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enHoras(-2),
    }); // PROGRAMADO con salida pasada
    await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enHoras(0.5),
    }); // dentro del cierre de U2 (1 h nacional)

    const r = await obtener(v.codigo).expect(200);
    const candidatos = (r.body as Pantalla).candidatos;
    expect(candidatos.map((x) => [x.codigo, x.accion])).toEqual([
      [igual.codigo, 'REPROGRAMAR'],
      [mismoOrigen.codigo, 'REUBICAR'],
      [internacional.codigo, 'REUBICAR'],
      [mismoDestino.codigo, 'REUBICAR'],
      [sinCupo.codigo, 'REPROGRAMAR'],
    ]);
    expect(candidatos[0].cupos).toEqual({ ECONOMICA: 125, PRIMERA: 22 });
    expect(candidatos[2]).toMatchObject({
      tipo: 'INTERNACIONAL',
      cupos: { ECONOMICA: 200, PRIMERA: 50 },
    });
    expect(candidatos[4].cupos).toEqual({ ECONOMICA: 0, PRIMERA: 25 });
  });

  it('B1.3: la ocupación trae, por comprador y candidato, los tiquetes pagados; documentosActivos trae las claves de los tiquetes activos de cualquier cliente (J4)', async () => {
    const v = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(5),
    });
    const otro = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(6),
    });
    const c = await cliente();
    const otroCliente = await cliente();
    await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c,
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const v1 = await crearViajero(ds);
    const v2 = await crearViajero(ds);
    const v3 = await crearViajero(ds);
    const v4 = await crearViajero(ds);
    await crearReserva(ds, {
      codigoVuelo: otro.codigo,
      idCliente: c,
      estado: EstadoReserva.PAGADA,
      idsViajero: [v1, v2],
      tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.PRIMERA }],
    });
    await crearReserva(ds, {
      codigoVuelo: otro.codigo,
      idCliente: c,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(5),
      idsViajero: [v3],
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    await crearReserva(ds, {
      codigoVuelo: otro.codigo,
      idCliente: c,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(-5),
      idsViajero: [v4],
      tiquetes: [{ clase: Clase.ECONOMICA }],
    }); // vencida: no cuenta
    await crearReserva(ds, {
      codigoVuelo: otro.codigo,
      idCliente: otroCliente,
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    }); // otro cliente que no está en el lote: no aparece
    const r = await obtener(v.codigo).expect(200);
    const { ocupacion } = r.body as Pantalla;
    expect(ocupacion).toHaveLength(1);
    expect(ocupacion[0]).toMatchObject({
      idCliente: c,
      codigoVuelo: otro.codigo,
      tiquetesPagados: 2,
    });
    expect(ocupacion[0]).not.toHaveProperty('idViajeros');
    const claves: { id_viajero: string; clave: string }[] = await ds.query(
      `SELECT id_viajero, md5(tipo_documento || '|' || documento) AS clave
       FROM viajero WHERE id_viajero = ANY($1::uuid[])`,
      [[v1, v2, v3, v4]],
    );
    const clave = (id: string) =>
      claves.find((x) => x.id_viajero === id)!.clave;
    // Pagadas y reservadas vigentes de cualquier cliente cuentan; la vencida no.
    const activos = (r.body as Pantalla).documentosActivos;
    expect(activos).toHaveLength(1);
    expect(activos[0].codigoVuelo).toBe(otro.codigo);
    expect(activos[0].claves).toHaveLength(4);
    expect(activos[0].claves).toEqual(
      expect.arrayContaining([clave(v1), clave(v2), clave(v3)]),
    );
    expect(activos[0].claves).not.toContain(clave(v4));
  });

  it('B1.1: la tarjeta de un T′ sale de la cadena id_reserva_origen, de uno y de dos saltos', async () => {
    const v = await crearVuelo(ds, { salida: enDias(5) });
    const antes = await crearVuelo(ds, { salida: enDias(4) });
    const c = await cliente();
    const tarjeta = await crearTarjeta(ds, c, 500_000);
    const r0 = await crearReserva(ds, {
      codigoVuelo: antes.codigo,
      idCliente: c,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjeta,
      tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
    });
    const r1 = await crearReserva(ds, {
      codigoVuelo: antes.codigo,
      idCliente: c,
      estado: EstadoReserva.PAGADA,
      idReservaOrigen: r0.id,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c,
      estado: EstadoReserva.PAGADA,
      idReservaOrigen: r0.id,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    }); // un salto
    await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c,
      estado: EstadoReserva.PAGADA,
      idReservaOrigen: r1.id,
      tiquetes: [{ clase: Clase.PRIMERA }],
    }); // dos saltos
    const u: { u: string }[] = await ds.query(
      `SELECT right(numero, 4) AS u FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [tarjeta],
    );
    const r = await obtener(v.codigo).expect(200);
    const tiquetes = (r.body as Pantalla).reservas.flatMap((x) => x.tiquetes);
    expect(tiquetes).toHaveLength(2);
    expect(tiquetes.map((t) => t.tarjetaUltimos4)).toEqual([u[0].u, u[0].u]);
  });

  it('B1.7: solo con reservas RESERVADA vigentes responde con la lista vacía y el conteo de reservas sin pagar', async () => {
    const v = await crearVuelo(ds, { salida: enDias(5) });
    for (let i = 0; i < 2; i++) {
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: await cliente(),
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
    }
    const r = await obtener(v.codigo).expect(200);
    const cuerpo = r.body as Pantalla;
    expect(cuerpo.reservas).toEqual([]);
    expect(cuerpo.ocupacion).toEqual([]);
    expect(cuerpo.conteos).toEqual({
      tiquetesPagados: 0,
      economica: 0,
      primera: 0,
      reservasConPagados: 0,
      reservasSinPagar: 2,
    });
  });

  describe('B1.8: rechazos', () => {
    it('sin ventas: 409 VUELO_SIN_VENTAS con la sugerencia de «Cancelar vuelo»', async () => {
      const v = await crearVuelo(ds, { salida: enDias(5) });
      const r = await obtener(v.codigo).expect(409);
      expect(codigoError(r)).toBe('VUELO_SIN_VENTAS');
      expect((r.body as CuerpoError).mensaje).toBe(
        'Este vuelo no tiene ventas ni reservas vigentes. Usa «Cancelar vuelo».',
      );
    });

    it('una RESERVADA vencida no cuenta como venta', async () => {
      const v = await crearVuelo(ds, { salida: enDias(5) });
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: await cliente(),
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(-1),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const r = await obtener(v.codigo).expect(409);
      expect(codigoError(r)).toBe('VUELO_SIN_VENTAS');
    });

    it.each([
      ['REALIZADO', EstadoVuelo.REALIZADO, 5],
      ['CANCELADO', EstadoVuelo.CANCELADO, 5],
      ['PROGRAMADO con la salida pasada', EstadoVuelo.PROGRAMADO, -1],
    ])('%s: 409 VUELO_NO_EDITABLE', async (_n, estado, dias) => {
      const v = await crearVuelo(ds, { salida: enDias(dias), estado });
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: await cliente(),
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const r = await obtener(v.codigo).expect(409);
      expect(codigoError(r)).toBe('VUELO_NO_EDITABLE');
    });

    it('código inexistente o no numérico: 404', async () => {
      await obtener(999999).expect(404);
      await obtener('abc').expect(404);
    });

    it('visitante 401; cliente, root y administrador pendiente 403', async () => {
      const v = await crearVuelo(ds, { salida: enDias(5) });
      await http()
        .get(`/api/admin/vuelos/${v.codigo}/fuerza-mayor`)
        .expect(401);
      const cli = await crearCuenta(ds);
      await obtener(v.codigo, firmarToken(cli.id)).expect(403);
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      await obtener(v.codigo, firmarToken(root.id)).expect(403);
      const pendiente = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        estado: EstadoUsuario.PENDIENTE_REGISTRO,
        datosPersonales: false,
      });
      await obtener(v.codigo, firmarToken(pendiente.id)).expect(403);
    });
  });

  it('el cuerpo no trae nada de las promociones ni de la noticia (solo lectura)', async () => {
    const v = await crearVuelo(ds, { salida: enDias(5) });
    await crearNoticia(ds, { codigoVuelo: v.codigo });
    await crearPromocion(ds, v.codigo, 10);
    await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: await cliente(),
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    await obtener(v.codigo).expect(200);
    const filas: { estado: string; version: number }[] = await ds.query(
      `SELECT estado, version FROM vuelo WHERE codigo_vuelo = $1`,
      [v.codigo],
    );
    expect(filas[0]).toEqual({ estado: 'PROGRAMADO', version: 1 });
  });
});
