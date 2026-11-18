import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { DisponibilidadService } from '../src/vuelos/disponibilidad.service';
import { cuposClaseSql } from '../src/vuelos/dominio/cupos';
import { efectivamenteProgramado } from '../src/vuelos/dominio/estado-efectivo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import {
  crearCliente,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { limpiarBase } from './utilidades/limpiar-base';

const HORA_MS = 60 * 60 * 1000;
const futuro = () => new Date(Date.now() + 24 * HORA_MS);
const pasado = () => new Date(Date.now() - 24 * HORA_MS);

describe('Disponibilidad de vuelos (e2e)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let servicio: DisponibilidadService;

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    servicio = app.get(DisponibilidadService);
  });

  beforeEach(async () => {
    await limpiarBase(ds);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  const tiquetes = (clase: Clase, n: number) =>
    Array.from({ length: n }, () => ({ clase }));

  it('B4.3: «efectivamente PROGRAMADO» solo deja el PROGRAMADO con salida futura', async () => {
    const programadoFuturo = await crearVuelo(ds);
    await crearVuelo(ds, { salida: pasado() });
    await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO });
    await crearVuelo(ds, {
      estado: EstadoVuelo.REALIZADO,
      salida: pasado(),
    });
    const filas: { codigo_vuelo: number }[] = await ds.query(
      `SELECT v.codigo_vuelo FROM vuelo v WHERE ${efectivamenteProgramado('v')}`,
    );
    expect(filas).toEqual([{ codigo_vuelo: programadoFuturo.codigo }]);
  });

  it('B5.1: un vuelo sin reservas tiene todos los cupos (nacional e internacional)', async () => {
    const nacional = await crearVuelo(ds);
    const internacional = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Madrid',
    });
    expect(await servicio.cuposDisponibles(nacional.codigo)).toEqual({
      PRIMERA: 25,
      ECONOMICA: 125,
    });
    expect(await servicio.cuposDisponibles(internacional.codigo)).toEqual({
      PRIMERA: 50,
      ECONOMICA: 200,
    });
  });

  it('B5.2: solo restan los tiquetes de PAGADA y RESERVADA vigente, por clase', async () => {
    const vuelo = await crearVuelo(ds);
    const idCliente = await crearCliente(ds);
    const reservar = (
      estado: EstadoReserva,
      clase: Clase,
      n: number,
      fechaVencimiento?: Date,
    ) =>
      crearReserva(ds, {
        codigoVuelo: vuelo.codigo,
        idCliente,
        estado,
        fechaVencimiento,
        tiquetes: tiquetes(clase, n),
      });
    await reservar(EstadoReserva.PAGADA, Clase.ECONOMICA, 2);
    await reservar(EstadoReserva.PAGADA, Clase.PRIMERA, 1);
    await reservar(EstadoReserva.RESERVADA, Clase.ECONOMICA, 1, futuro());
    await reservar(EstadoReserva.RESERVADA, Clase.PRIMERA, 2, pasado());
    await reservar(EstadoReserva.RESERVADA, Clase.ECONOMICA, 3, pasado());
    // Un ítem del carrito no tiene tiquetes (N5): no resta cupos. Un carrito por cliente.
    for (const clase of [Clase.PRIMERA, Clase.ECONOMICA]) {
      await crearReserva(ds, {
        codigoVuelo: vuelo.codigo,
        idCliente: await crearCliente(ds),
        estado: EstadoReserva.EN_CARRITO,
        clase,
        cantidadPasajeros: 4,
        tiquetes: [],
      });
    }
    await reservar(EstadoReserva.VENCIDA, Clase.PRIMERA, 2);
    await reservar(EstadoReserva.VENCIDA, Clase.ECONOMICA, 2);
    await reservar(EstadoReserva.CANCELADA, Clase.PRIMERA, 2);
    await reservar(EstadoReserva.CANCELADA, Clase.ECONOMICA, 2);
    expect(await servicio.cuposDisponibles(vuelo.codigo)).toEqual({
      PRIMERA: 24,
      ECONOMICA: 122,
    });
  });

  describe('tieneVentas', () => {
    it.each([
      [EstadoReserva.VENCIDA, undefined],
      [EstadoReserva.CANCELADA, undefined],
      [EstadoReserva.RESERVADA, pasado()],
    ])('B5.3: %s sin vigencia no cuenta como venta', async (estado, venc) => {
      const vuelo = await crearVuelo(ds);
      await crearReserva(ds, {
        codigoVuelo: vuelo.codigo,
        idCliente: await crearCliente(ds),
        estado,
        fechaVencimiento: venc,
        tiquetes: tiquetes(Clase.ECONOMICA, 1),
      });
      expect(await servicio.tieneVentas(vuelo.codigo)).toBe(false);
    });

    it.each([
      [EstadoReserva.PAGADA, undefined],
      [EstadoReserva.RESERVADA, futuro()],
    ])('B5.3: %s vigente cuenta como venta', async (estado, venc) => {
      const vuelo = await crearVuelo(ds);
      await crearReserva(ds, {
        codigoVuelo: vuelo.codigo,
        idCliente: await crearCliente(ds),
        estado,
        fechaVencimiento: venc,
        tiquetes: tiquetes(Clase.PRIMERA, 1),
      });
      expect(await servicio.tieneVentas(vuelo.codigo)).toBe(true);
    });

    it('B5.3: un ítem EN_CARRITO (sin tiquetes) no cuenta como venta', async () => {
      const vuelo = await crearVuelo(ds);
      await crearReserva(ds, {
        codigoVuelo: vuelo.codigo,
        idCliente: await crearCliente(ds),
        estado: EstadoReserva.EN_CARRITO,
        cantidadPasajeros: 3,
        tiquetes: [],
      });
      expect(await servicio.tieneVentas(vuelo.codigo)).toBe(false);
    });

    it('un vuelo sin reservas no tiene ventas', async () => {
      const vuelo = await crearVuelo(ds);
      expect(await servicio.tieneVentas(vuelo.codigo)).toBe(false);
    });
  });

  it('B5.4: los tiquetes con y sin silla cuentan igual', async () => {
    const vuelo = await crearVuelo(ds);
    const silla: { id_silla: string }[] = await ds.query(
      `INSERT INTO silla (codigo_vuelo, numero, clase) VALUES ($1, 130, 'ECONOMICA')
       RETURNING id_silla`,
      [vuelo.codigo],
    );
    await crearReserva(ds, {
      codigoVuelo: vuelo.codigo,
      idCliente: await crearCliente(ds),
      estado: EstadoReserva.PAGADA,
      tiquetes: [
        { clase: Clase.ECONOMICA, idSilla: silla[0].id_silla },
        { clase: Clase.ECONOMICA },
      ],
    });
    expect((await servicio.cuposDisponibles(vuelo.codigo)).ECONOMICA).toBe(123);
  });

  it('cuposDeVuelos resuelve varios vuelos en una consulta', async () => {
    const a = await crearVuelo(ds);
    const b = await crearVuelo(ds, { origen: 'Bogotá', destino: 'Madrid' });
    await crearReserva(ds, {
      codigoVuelo: b.codigo,
      idCliente: await crearCliente(ds),
      estado: EstadoReserva.PAGADA,
      tiquetes: tiquetes(Clase.PRIMERA, 3),
    });
    const cupos = await servicio.cuposDeVuelos([a.codigo, b.codigo, 99999]);
    expect(cupos.get(a.codigo)).toEqual({ PRIMERA: 25, ECONOMICA: 125 });
    expect(cupos.get(b.codigo)).toEqual({ PRIMERA: 47, ECONOMICA: 200 });
    expect(cupos.has(99999)).toBe(false);
    expect((await servicio.cuposDeVuelos([])).size).toBe(0);
  });

  it('cuposClaseSql da los mismos cupos que cuposDeVuelos (fuente única)', async () => {
    const a = await crearVuelo(ds);
    const b = await crearVuelo(ds, { origen: 'Bogotá', destino: 'Madrid' });
    const idCliente = await crearCliente(ds);
    await crearReserva(ds, {
      codigoVuelo: a.codigo,
      idCliente,
      estado: EstadoReserva.PAGADA,
      tiquetes: [
        ...tiquetes(Clase.ECONOMICA, 3),
        ...tiquetes(Clase.PRIMERA, 2),
      ],
    });
    await crearReserva(ds, {
      codigoVuelo: b.codigo,
      idCliente,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: futuro(),
      tiquetes: tiquetes(Clase.PRIMERA, 4),
    });
    await crearReserva(ds, {
      codigoVuelo: b.codigo,
      idCliente,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: pasado(),
      tiquetes: tiquetes(Clase.ECONOMICA, 5),
    });
    const filas: {
      codigo_vuelo: number;
      cupos_economica: number;
      cupos_primera: number;
    }[] = await ds.query(
      `SELECT v.codigo_vuelo,
              ${cuposClaseSql('v', Clase.ECONOMICA)} AS cupos_economica,
              ${cuposClaseSql('v', Clase.PRIMERA)} AS cupos_primera
       FROM vuelo v ORDER BY v.codigo_vuelo`,
    );
    const cupos = await servicio.cuposDeVuelos([a.codigo, b.codigo]);
    expect(filas).toHaveLength(2);
    for (const f of filas) {
      expect(cupos.get(f.codigo_vuelo)).toEqual({
        ECONOMICA: f.cupos_economica,
        PRIMERA: f.cupos_primera,
      });
    }
    expect(filas[0]).toMatchObject({ cupos_economica: 122, cupos_primera: 23 });
    expect(filas[1]).toMatchObject({ cupos_economica: 200, cupos_primera: 46 });
  });

  it('un vuelo que no existe responde 404 NO_ENCONTRADO', async () => {
    await expect(servicio.cuposDisponibles(99999)).rejects.toMatchObject({
      estadoHttp: 404,
      codigo: 'NO_ENCONTRADO',
      message: 'No encontramos ese vuelo.',
    });
  });

  describe('B5.5: bloqueo', () => {
    it('una segunda transacción no obtiene el vuelo hasta que termina la primera', async () => {
      const vuelo = await crearVuelo(ds);
      const primera = ds.createQueryRunner();
      const segunda = ds.createQueryRunner();
      try {
        await primera.connect();
        await segunda.connect();
        await primera.startTransaction();
        const bloqueado = await servicio.bloquearVuelo(
          primera.manager,
          vuelo.codigo,
        );
        expect(bloqueado).toMatchObject({
          codigoVuelo: vuelo.codigo,
          tipo: 'NACIONAL',
          estado: 'PROGRAMADO',
          version: 1,
        });
        expect(bloqueado.salida).toBeInstanceOf(Date);

        const intentar = `SELECT 1 FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE NOWAIT`;
        await segunda.startTransaction();
        await expect(
          segunda.query(intentar, [vuelo.codigo]),
        ).rejects.toMatchObject({ code: '55P03' });
        await segunda.rollbackTransaction();

        await primera.commitTransaction();
        await segunda.startTransaction();
        await expect(
          segunda.query(intentar, [vuelo.codigo]),
        ).resolves.toHaveLength(1);
        await segunda.commitTransaction();
      } finally {
        if (primera.isTransactionActive) await primera.rollbackTransaction();
        if (segunda.isTransactionActive) await segunda.rollbackTransaction();
        await primera.release();
        await segunda.release();
      }
    });

    it('bloquearVuelos devuelve los vuelos en orden ascendente de código', async () => {
      const a = await crearVuelo(ds);
      const b = await crearVuelo(ds);
      const c = await crearVuelo(ds);
      const resultado = await ds.transaction((manager) =>
        servicio.bloquearVuelos(manager, [c.codigo, a.codigo, b.codigo]),
      );
      expect(resultado.map((v) => v.codigoVuelo)).toEqual([
        a.codigo,
        b.codigo,
        c.codigo,
      ]);
    });

    it('bloquear un vuelo que no existe responde 404', async () => {
      await expect(
        ds.transaction((manager) => servicio.bloquearVuelo(manager, 99999)),
      ).rejects.toMatchObject({ estadoHttp: 404, codigo: 'NO_ENCONTRADO' });
    });
  });

  it('los métodos corren dentro de la transacción de quien llama', async () => {
    const vuelo = await crearVuelo(ds);
    const idCliente = await crearCliente(ds);
    await ds.transaction(async (manager) => {
      const reserva: { id_reserva: string }[] = await manager.query(
        `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, estado, fecha_pago)
         VALUES ('R900001', $1, $2, 'PAGADA', now()) RETURNING id_reserva`,
        [idCliente, vuelo.codigo],
      );
      const viajero: { id_viajero: string }[] = await manager.query(
        `INSERT INTO viajero (tipo_documento, documento, nombres, apellidos, fecha_nacimiento, genero,
                              telefono, correo, nombre_contacto, telefono_contacto)
         VALUES ('OTRO', 'TX00001', 'A', 'B', '1990-01-01', 'FEMENINO', '3001234567', 'a@b.co', 'C',
                 '3001234568')
         RETURNING id_viajero`,
      );
      await manager.query(
        `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
         VALUES ($1, $2, 'PRIMERA', 1000, 0)`,
        [reserva[0].id_reserva, viajero[0].id_viajero],
      );
      expect(await servicio.tieneVentas(vuelo.codigo, manager)).toBe(true);
      expect(
        (await servicio.cuposDisponibles(vuelo.codigo, manager)).PRIMERA,
      ).toBe(24);
    });
  });
});
