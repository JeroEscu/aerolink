import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { bloquearFila, esperarBloqueados } from './utilidades/barrera-bloqueo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearReserva,
  crearTarjeta,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const enHoras = (h: number) => new Date(Date.now() + h * 3_600_000);

describe('Fuerza mayor: concurrencia con la misma tarjeta (e2e, E5.2, E7, PRU-7)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tokenAdmin: string;

  const cancelar = (codigo: number) =>
    request(app.getHttpServer())
      .post(`/api/admin/vuelos/${codigo}/fuerza-mayor`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ version: 1, motivo: 'HUELGA' });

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

  const saldo = async (idTarjeta: string): Promise<string> => {
    const f: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [idTarjeta],
    );
    return f[0].saldo;
  };

  /** Recorre los movimientos por `numero` y comprueba cada `saldo_posterior`. */
  const comprobarCadena = async (idTarjeta: string) => {
    const movs: {
      tipo: string;
      monto: string;
      saldo_posterior: string;
    }[] = await ds.query(
      `SELECT tipo, trunc(monto)::text AS monto, trunc(saldo_posterior)::text AS saldo_posterior
       FROM movimiento_financiero WHERE id_tarjeta = $1 ORDER BY numero`,
      [idTarjeta],
    );
    let corriente = 0n;
    for (const m of movs) {
      corriente += m.tipo === 'PAGO' ? -BigInt(m.monto) : BigInt(m.monto);
      expect(m.saldo_posterior).toBe(corriente.toString());
    }
    expect(await saldo(idTarjeta)).toBe(corriente.toString());
    return movs;
  };

  /**
   * Dos vuelos que salen en menos de una hora (sin ventana: se reembolsa de
   * inmediato) con reservas PAGADAS de un mismo cliente, con la misma tarjeta.
   */
  const montar = async (horasA = 0.5, horasB = 0.6) => {
    const cliente = (await crearCuenta(ds)).id;
    const tarjeta = await crearTarjeta(ds, cliente, 5_000_000);
    const venta = async (horas: number) => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enHoras(horas),
      });
      const r = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: cliente,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [
          { clase: Clase.ECONOMICA, precioPagado: 100_000 },
          { clase: Clase.ECONOMICA, precioPagado: 200_000 },
          { clase: Clase.PRIMERA, precioPagado: 300_000 },
        ],
      });
      return { v, r };
    };
    const a = await venta(horasA);
    const b = await venta(horasB);
    const saldoAntes = await saldo(tarjeta);
    return { tarjeta, a, b, saldoAntes };
  };

  it('E5.2: dos cancelaciones sin ventana, a la vez, con reembolsos a la misma tarjeta dan 200, sin interbloqueo, con saldo y saldo_posterior exactos', async () => {
    const m = await montar();
    // La barrera retiene la tarjeta hasta que las dos cancelaciones ya
    // bloquearon su vuelo y su reserva y esperan la tarjeta.
    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM tarjeta_simulada WHERE id_tarjeta = $1 FOR UPDATE`,
      [m.tarjeta],
    );
    let x: request.Response;
    let y: request.Response;
    try {
      const pendientes = Promise.all([
        cancelar(m.a.v.codigo),
        cancelar(m.b.v.codigo),
      ]);
      await esperarBloqueados(ds, 2);
      await barrera.soltar();
      [x, y] = await pendientes;
    } finally {
      await barrera.soltar();
    }
    expect([x.status, y.status]).toEqual([200, 200]);
    expect(JSON.stringify([x.body, y.body])).not.toMatch(/40P01|deadlock/i);

    expect(await saldo(m.tarjeta)).toBe(
      String(BigInt(m.saldoAntes) + 1_200_000n),
    );
    const movs = await comprobarCadena(m.tarjeta);
    expect(movs.filter((mv) => mv.tipo === 'REINTEGRO')).toHaveLength(6);
    const res: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM resolucion_afectacion WHERE automatica`,
    );
    expect(Number(res[0].n)).toBe(6);
  }, 60_000);

  it('E5.2: dos cancelaciones con ventana a la vez no tocan la tarjeta y las dos dan 200', async () => {
    const m = await montar(72, 73);
    const [x, y] = await Promise.all([
      cancelar(m.a.v.codigo),
      cancelar(m.b.v.codigo),
    ]);
    expect([x.status, y.status]).toEqual([200, 200]);
    expect(await saldo(m.tarjeta)).toBe(m.saldoAntes);
    const resoluciones: unknown[] = await ds.query(
      `SELECT 1 FROM resolucion_afectacion`,
    );
    expect(resoluciones).toHaveLength(0);
  }, 60_000);
});
