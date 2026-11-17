import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import {
  crearCliente,
  crearReserva,
  crearTarjeta,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { limpiarBase } from './utilidades/limpiar-base';

describe('Fábricas de prueba con el modelo definitivo (e2e, E7.1)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
  });

  beforeEach(async () => {
    await limpiarBase(ds);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  const movimientos = async (idTarjeta: string) => {
    const filas: { tipo: string; monto: string; saldo_posterior: string }[] =
      await ds.query(
        `SELECT tipo, trunc(monto)::text AS monto, trunc(saldo_posterior)::text AS saldo_posterior
         FROM movimiento_financiero WHERE id_tarjeta = $1 ORDER BY numero`,
        [idTarjeta],
      );
    return filas;
  };
  const saldo = async (idTarjeta: string): Promise<string> => {
    const filas: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [idTarjeta],
    );
    return filas[0].saldo;
  };

  it('una tarjeta con saldo queda con su RECARGA; el PAGO de una reserva PAGADA descuenta y guarda saldo_posterior', async () => {
    const vuelo = await crearVuelo(ds);
    const cliente = await crearCliente(ds);
    const tarjeta = await crearTarjeta(ds, cliente, 500_000);
    expect(await saldo(tarjeta)).toBe('500000');
    expect(await movimientos(tarjeta)).toEqual([
      { tipo: 'RECARGA', monto: '500000', saldo_posterior: '500000' },
    ]);

    await crearReserva(ds, {
      codigoVuelo: vuelo.codigo,
      idCliente: cliente,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjeta,
      tiquetes: [
        { clase: Clase.ECONOMICA, precioPagado: 150_000 },
        {
          clase: Clase.PRIMERA,
          precioPagado: 200_000,
          porcentajeDescuento: 10,
        },
      ],
    });
    expect(await saldo(tarjeta)).toBe('150000');
    expect(await movimientos(tarjeta)).toEqual([
      { tipo: 'RECARGA', monto: '500000', saldo_posterior: '500000' },
      { tipo: 'PAGO', monto: '350000', saldo_posterior: '150000' },
    ]);
    const suma: { s: string }[] = await ds.query(
      `SELECT trunc(sum(CASE WHEN tipo = 'PAGO' THEN -monto ELSE monto END))::text AS s
       FROM movimiento_financiero WHERE id_tarjeta = $1`,
      [tarjeta],
    );
    expect(suma[0].s).toBe(await saldo(tarjeta));
    const porcentajes: { porcentaje_descuento: number }[] = await ds.query(
      `SELECT porcentaje_descuento FROM tiquete ORDER BY precio_pagado`,
    );
    expect(porcentajes.map((p) => p.porcentaje_descuento)).toEqual([0, 10]);
  });

  it('un PAGO que no alcanza lanza un error claro y no cambia nada', async () => {
    const vuelo = await crearVuelo(ds);
    const cliente = await crearCliente(ds);
    const tarjeta = await crearTarjeta(ds, cliente, 1000);
    await expect(
      crearReserva(ds, {
        codigoVuelo: vuelo.codigo,
        idCliente: cliente,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [{ clase: Clase.ECONOMICA, precioPagado: 5000 }],
      }),
    ).rejects.toThrow(/crea la tarjeta con más saldo/);
    expect(await saldo(tarjeta)).toBe('1000');
  });

  it('las demás reservas cumplen las restricciones por estado y el ítem EN_CARRITO no tiene código ni tiquetes', async () => {
    const vuelo = await crearVuelo(ds);
    const cliente = await crearCliente(ds);
    for (const estado of [
      EstadoReserva.RESERVADA,
      EstadoReserva.VENCIDA,
      EstadoReserva.CANCELADA,
    ]) {
      await crearReserva(ds, {
        codigoVuelo: vuelo.codigo,
        idCliente: cliente,
        estado,
        fechaVencimiento:
          estado === EstadoReserva.RESERVADA
            ? new Date(Date.now() + 3_600_000)
            : undefined,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
    }
    const item = await crearReserva(ds, {
      codigoVuelo: vuelo.codigo,
      idCliente: cliente,
      estado: EstadoReserva.EN_CARRITO,
      clase: Clase.PRIMERA,
      cantidadPasajeros: 2,
      tiquetes: [],
    });
    const filas: {
      codigo_reserva: string | null;
      clase: string;
      cantidad_pasajeros: number;
      tiquetes: string;
    }[] = await ds.query(
      `SELECT r.codigo_reserva, r.clase, r.cantidad_pasajeros,
              (SELECT count(*) FROM tiquete t WHERE t.id_reserva = r.id_reserva)::text AS tiquetes
       FROM reserva r WHERE r.id_reserva = $1`,
      [item.id],
    );
    expect(filas[0]).toEqual({
      codigo_reserva: null,
      clase: 'PRIMERA',
      cantidad_pasajeros: 2,
      tiquetes: '0',
    });
  });
});
