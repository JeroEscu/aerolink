import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearReserva,
  crearTarjeta,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const MOTIVO = 'Cierre del aeropuerto por tormenta eléctrica';
const enDias = (d: number) => new Date(Date.now() + d * 24 * 3_600_000);

type Resolucion = {
  idTiquete: string;
  tipo: 'REPROGRAMAR' | 'REUBICAR' | 'REINTEGRAR';
  codigoVueloNuevo?: number;
};

describe('Fuerza mayor: concurrencia con la misma tarjeta (e2e, E5.2, E5.3, PRU-7)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tokenAdmin: string;

  const confirmar = (codigo: number, resoluciones: Resolucion[]) =>
    request(app.getHttpServer())
      .post(`/api/admin/vuelos/${codigo}/fuerza-mayor`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ version: 1, motivo: MOTIVO, resoluciones });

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

  /** Dos vuelos con reservas PAGADAS de un mismo cliente, pagadas con la misma tarjeta. */
  const montar = async () => {
    const cliente = (await crearCuenta(ds)).id;
    const tarjeta = await crearTarjeta(ds, cliente, 5_000_000);
    const venta = async (dias: number) => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(dias),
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
    const a = await venta(5);
    const b = await venta(6);
    const saldoAntes = await saldo(tarjeta);
    return { tarjeta, a, b, saldoAntes };
  };

  const reintegrarTodo = (r: { idsTiquete: string[] }): Resolucion[] =>
    r.idsTiquete.map((idTiquete) => ({
      idTiquete,
      tipo: 'REINTEGRAR' as const,
    }));

  it('E5.2: dos cancelaciones simultáneas con reintegros a la misma tarjeta dan 200, sin interbloqueo, con saldo y saldo_posterior exactos', async () => {
    const m = await montar();
    const [x, y] = await Promise.all([
      confirmar(m.a.v.codigo, reintegrarTodo(m.a.r)),
      confirmar(m.b.v.codigo, reintegrarTodo(m.b.r)),
    ]);
    expect([x.status, y.status]).toEqual([200, 200]);
    expect(JSON.stringify([x.body, y.body])).not.toMatch(/40P01|deadlock/i);

    expect(await saldo(m.tarjeta)).toBe(
      String(BigInt(m.saldoAntes) + 1_200_000n),
    );
    const movs = await comprobarCadena(m.tarjeta);
    expect(movs.filter((mv) => mv.tipo === 'REINTEGRO')).toHaveLength(6);
  }, 60_000);

  it('E5.2 y E5.3: con vuelos nuevos compartidos y los lotes en orden cruzado, también dan 200 y la cadena de saldos es exacta', async () => {
    const m = await montar();
    const n1 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(8),
    });
    const n2 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(9),
    });
    const loteA: Resolucion[] = [
      {
        idTiquete: m.a.r.idsTiquete[0],
        tipo: 'REPROGRAMAR',
        codigoVueloNuevo: n1.codigo,
      },
      {
        idTiquete: m.a.r.idsTiquete[1],
        tipo: 'REPROGRAMAR',
        codigoVueloNuevo: n2.codigo,
      },
      { idTiquete: m.a.r.idsTiquete[2], tipo: 'REINTEGRAR' },
    ];
    const loteB: Resolucion[] = [
      {
        idTiquete: m.b.r.idsTiquete[0],
        tipo: 'REPROGRAMAR',
        codigoVueloNuevo: n2.codigo,
      },
      {
        idTiquete: m.b.r.idsTiquete[1],
        tipo: 'REPROGRAMAR',
        codigoVueloNuevo: n1.codigo,
      },
      { idTiquete: m.b.r.idsTiquete[2], tipo: 'REINTEGRAR' },
    ];
    const [x, y] = await Promise.all([
      confirmar(m.a.v.codigo, loteA),
      confirmar(m.b.v.codigo, loteB),
    ]);
    expect([x.status, y.status]).toEqual([200, 200]);
    expect(await saldo(m.tarjeta)).toBe(
      String(BigInt(m.saldoAntes) + 600_000n),
    );
    await comprobarCadena(m.tarjeta);
  }, 60_000);
});
