import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { TareaReembolsoAutomaticoService } from '../src/vuelos/tarea-reembolso-automatico.service';
import { bloquearFila, esperarBloqueados } from './utilidades/barrera-bloqueo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearNoticia,
  crearReserva,
  crearTarjeta,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const enDias = (d: number) => new Date(Date.now() + d * 24 * 3_600_000);

type Solucion = {
  idTiquete: string;
  tipo: 'REPROGRAMAR' | 'REUBICAR' | 'REINTEGRAR';
  codigoVueloNuevo?: number;
};

describe('Solución de la fuerza mayor: concurrencia (e2e, E6, E7, X16, PRU-7)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tarea: TareaReembolsoAutomaticoService;

  const http = () => request(app.getHttpServer());
  const confirmar = (
    idReserva: string,
    soluciones: Solucion[],
    token: string,
  ) =>
    http()
      .post(`/api/reservas/${idReserva}/solucion`)
      .set('Authorization', `Bearer ${token}`)
      .send({ soluciones });
  const codigoError = (r: { body: unknown }) => (r.body as CuerpoError).codigo;
  const cliente = async () => (await crearCuenta(ds)).id;

  const vueloCancelado = async (
    origen = 'Bogotá',
    destino = 'Medellín',
    salida = enDias(5),
  ) => {
    const v = await crearVuelo(ds, {
      origen,
      destino,
      salida,
      estado: EstadoVuelo.CANCELADO,
    });
    await crearNoticia(ds, {
      codigoVuelo: v.codigo,
      tipo: 'CANCELACION',
      titulo: `Vuelo ${v.codigo} cancelado por fuerza mayor`,
      contenido: `${origen} → ${destino}\nSale el 01/01/2027 a las 10:00 · ${origen}, UTC-5\nMotivo: Huelga o paro del personal`,
    });
    return v;
  };
  /** Un comprador con una tarjeta y una reserva pagada de `tiquetes` en `codigoVuelo`. */
  const comprador = async (codigoVuelo: number, tiquetes: number) => {
    const id = await cliente();
    const tarjeta = await crearTarjeta(ds, id, 5_000_000);
    const reserva = await crearReserva(ds, {
      codigoVuelo,
      idCliente: id,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjeta,
      tiquetes: Array.from({ length: tiquetes }, () => ({
        clase: Clase.ECONOMICA,
        precioPagado: 100_000,
      })),
    });
    return { id, token: firmarToken(id), tarjeta, reserva };
  };
  const llenar = async (codigo: number, cantidad: number) => {
    const r = await crearReserva(ds, {
      codigoVuelo: codigo,
      idCliente: await cliente(),
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    if (cantidad > 1) {
      await ds.query(
        `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
         SELECT $1::uuid, t.id_viajero, 'ECONOMICA', 100000, 0
         FROM tiquete t, generate_series(1, $3::int) WHERE t.id_tiquete = $2::uuid`,
        [r.id, r.idsTiquete[0], cantidad - 1],
      );
    }
  };
  const contar = async (sql: string, parametros: unknown[] = []) => {
    const f: { n: string }[] = await ds.query(sql, parametros);
    return Number(f[0].n);
  };
  const saldo = async (idTarjeta: string): Promise<string> => {
    const f: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [idTarjeta],
    );
    return f[0].saldo;
  };

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    tarea = app.get(TareaReembolsoAutomaticoService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
  });

  it('F3.8 (caso 2): el doble envío de la misma confirmación se aplica una sola vez; el segundo recibe «ya tiene solución»', async () => {
    const v = await vueloCancelado();
    const n1 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(6),
    });
    const c = await comprador(v.codigo, 2);
    const soluciones: Solucion[] = [
      {
        idTiquete: c.reserva.idsTiquete[0],
        tipo: 'REPROGRAMAR',
        codigoVueloNuevo: n1.codigo,
      },
      { idTiquete: c.reserva.idsTiquete[1], tipo: 'REINTEGRAR' },
    ];
    const saldoAntes = await saldo(c.tarjeta);

    // La barrera retiene la fila de la reserva: los dos envíos quedan
    // esperando antes de decidir cuál aplica.
    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM reserva WHERE id_reserva = $1 FOR UPDATE`,
      [c.reserva.id],
    );
    let x: request.Response;
    let y: request.Response;
    try {
      const pendientes = Promise.all([
        confirmar(c.reserva.id, soluciones, c.token),
        confirmar(c.reserva.id, soluciones, c.token),
      ]);
      await esperarBloqueados(ds, 2);
      await barrera.soltar();
      [x, y] = await pendientes;
    } finally {
      await barrera.soltar();
    }
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const perdedor = x.status === 409 ? x : y;
    expect(codigoError(perdedor)).toBe('SOLUCION_NO_DISPONIBLE');
    expect((perdedor.body as CuerpoError).mensaje).toBe(
      'Esta compra ya tiene solución.',
    );

    // Una sola reserva nueva, un solo conjunto de resoluciones y un solo reembolso.
    expect(
      await contar(
        `SELECT count(*) AS n FROM reserva WHERE id_reserva_origen = $1`,
        [c.reserva.id],
      ),
    ).toBe(1);
    expect(
      await contar(`SELECT count(*) AS n FROM resolucion_afectacion`),
    ).toBe(2);
    expect(
      await contar(
        `SELECT count(*) AS n FROM movimiento_financiero WHERE tipo = 'REINTEGRO'`,
      ),
    ).toBe(1);
    expect(await saldo(c.tarjeta)).toBe(String(BigInt(saldoAntes) + 100_000n));
  }, 60_000);

  it('F3.8 (caso 3): dos compradores eligen a la vez el último cupo; solo uno pasa y la reserva del otro sigue pendiente', async () => {
    const v = await vueloCancelado();
    const n2 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Cali',
      salida: enDias(7),
    });
    await llenar(n2.codigo, 124); // queda 1 cupo en económica
    const camila = await comprador(v.codigo, 1);
    const pedro = await comprador(v.codigo, 1);
    const eligen = (c: typeof camila) =>
      confirmar(
        c.reserva.id,
        [
          {
            idTiquete: c.reserva.idsTiquete[0],
            tipo: 'REUBICAR',
            codigoVueloNuevo: n2.codigo,
          },
        ],
        c.token,
      );

    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE`,
      [n2.codigo],
    );
    let x: request.Response;
    let y: request.Response;
    try {
      const pendientes = Promise.all([eligen(camila), eligen(pedro)]);
      await esperarBloqueados(ds, 2);
      await barrera.soltar();
      [x, y] = await pendientes;
    } finally {
      await barrera.soltar();
    }
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const perdedor = x.status === 409 ? x : y;
    expect(codigoError(perdedor)).toBe('CUPO_INSUFICIENTE');
    expect(JSON.stringify([x.body, y.body])).not.toMatch(/40P01|deadlock/i);

    // Los cupos de 1022 quedan en 0, nunca negativos.
    const ocupados = await contar(
      `SELECT count(*) AS n FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.codigo_vuelo = $1 AND r.estado = 'PAGADA' AND t.clase = 'ECONOMICA'`,
      [n2.codigo],
    );
    expect(ocupados).toBe(125);
    // La reserva que perdió sigue pendiente: sin resoluciones y con su página abierta.
    const idPerdedor = x.status === 409 ? camila.reserva.id : pedro.reserva.id;
    const tokenPerdedor = x.status === 409 ? camila.token : pedro.token;
    expect(
      await contar(
        `SELECT count(*) AS n FROM resolucion_afectacion ra
         JOIN tiquete t ON t.id_tiquete = ra.id_tiquete WHERE t.id_reserva = $1`,
        [idPerdedor],
      ),
    ).toBe(0);
    await http()
      .get(`/api/reservas/${idPerdedor}/solucion`)
      .set('Authorization', `Bearer ${tokenPerdedor}`)
      .expect(200);
  }, 60_000);

  it('F3.8 (caso 4): la confirmación contra el administrador que cancela el vuelo nuevo no se interbloquea: o la confirmación falla o la reserva nueva queda pendiente', async () => {
    const v = await vueloCancelado();
    const n1 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(6),
    });
    // 1021 tiene una venta propia, así que el administrador puede cancelarlo.
    await comprador(n1.codigo, 1);
    const camila = await comprador(v.codigo, 1);
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    const cancelarNuevo = () =>
      http()
        .post(`/api/admin/vuelos/${n1.codigo}/fuerza-mayor`)
        .set('Authorization', `Bearer ${firmarToken(admin.id)}`)
        .send({ version: 1, motivo: 'HUELGA' });

    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE`,
      [n1.codigo],
    );
    let respComprador: request.Response;
    let administrador: request.Response;
    try {
      const pendientes = Promise.all([
        confirmar(
          camila.reserva.id,
          [
            {
              idTiquete: camila.reserva.idsTiquete[0],
              tipo: 'REPROGRAMAR',
              codigoVueloNuevo: n1.codigo,
            },
          ],
          camila.token,
        ),
        cancelarNuevo(),
      ]);
      await esperarBloqueados(ds, 2);
      await barrera.soltar();
      [respComprador, administrador] = await pendientes;
    } finally {
      await barrera.soltar();
    }
    expect(administrador.status).toBe(200);
    expect([200, 400]).toContain(respComprador.status);
    expect(
      JSON.stringify([respComprador.body, administrador.body]),
    ).not.toMatch(/40P01|deadlock/i);
    const estadoN1: { estado: string }[] = await ds.query(
      `SELECT estado FROM vuelo WHERE codigo_vuelo = $1`,
      [n1.codigo],
    );
    expect(estadoN1[0].estado).toBe('CANCELADO');

    const nuevas: { id_reserva: string }[] = await ds.query(
      `SELECT id_reserva FROM reserva WHERE id_reserva_origen = $1`,
      [camila.reserva.id],
    );
    if (respComprador.status === 200) {
      // Ganó la confirmación: la reserva nueva en 1021 quedó pendiente de solución.
      expect(nuevas).toHaveLength(1);
      const enResolucion = await contar(
        `SELECT count(*) AS n FROM resolucion_afectacion ra
         JOIN tiquete t ON t.id_tiquete = ra.id_tiquete WHERE t.id_reserva = $1`,
        [nuevas[0].id_reserva],
      );
      expect(enResolucion).toBe(0);
      await http()
        .get(`/api/reservas/${nuevas[0].id_reserva}/solucion`)
        .set('Authorization', `Bearer ${camila.token}`)
        .expect(200);
    } else {
      // Ganó el administrador: 1021 ya estaba cancelado y la reserva sigue pendiente.
      expect(codigoError(respComprador)).toBe('VALIDACION');
      expect(nuevas).toHaveLength(0);
      await http()
        .get(`/api/reservas/${camila.reserva.id}/solucion`)
        .set('Authorization', `Bearer ${camila.token}`)
        .expect(200);
    }
  }, 60_000);

  it('F3.8 (caso 1): la confirmación del comprador y el reembolso automático a la vez dan un solo resultado, nunca los dos, con el saldo igual a la suma de los movimientos', async () => {
    // Sale en 2 h: el plazo (1 h antes) aún no vence para el comprador, pero
    // la tarea corre con la hora del plazo + 1 minuto.
    const salida = new Date(Date.now() + 2 * 3_600_000);
    const v = await vueloCancelado('Bogotá', 'Medellín', salida);
    const n1 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(6),
    });
    const c = await comprador(v.codigo, 3);
    const soluciones: Solucion[] = [
      {
        idTiquete: c.reserva.idsTiquete[0],
        tipo: 'REPROGRAMAR',
        codigoVueloNuevo: n1.codigo,
      },
      { idTiquete: c.reserva.idsTiquete[1], tipo: 'REINTEGRAR' },
      { idTiquete: c.reserva.idsTiquete[2], tipo: 'REINTEGRAR' },
    ];
    const tardia = new Date(salida.getTime() - 3_600_000 + 60_000);

    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM reserva WHERE id_reserva = $1 FOR UPDATE`,
      [c.reserva.id],
    );
    let respuesta: request.Response;
    let reembolsadas: number;
    try {
      const pendientes = Promise.all([
        confirmar(c.reserva.id, soluciones, c.token),
        tarea.reembolsarVencidas(tardia),
      ]);
      await esperarBloqueados(ds, 2);
      await barrera.soltar();
      [respuesta, reembolsadas] = await pendientes;
    } finally {
      await barrera.soltar();
    }
    expect(JSON.stringify(respuesta.body)).not.toMatch(/40P01|deadlock/i);
    const filas: { automatica: boolean }[] = await ds.query(
      `SELECT automatica FROM resolucion_afectacion`,
    );
    const reintegros = await contar(
      `SELECT count(*) AS n FROM movimiento_financiero WHERE tipo = 'REINTEGRO'`,
    );
    if (respuesta.status === 200) {
      // Ganó el comprador: la tarea no encuentra nada.
      expect(reembolsadas).toBe(0);
      expect(filas).toHaveLength(3);
      expect(filas.every((f) => !f.automatica)).toBe(true);
      expect(reintegros).toBe(2);
    } else {
      // Ganó la tarea: reembolsó todos los tiquetes y el comprador ve «ya tiene solución».
      expect(respuesta.status).toBe(409);
      expect(codigoError(respuesta)).toBe('SOLUCION_NO_DISPONIBLE');
      expect(reembolsadas).toBe(1);
      expect(filas).toHaveLength(3);
      expect(filas.every((f) => f.automatica)).toBe(true);
      expect(reintegros).toBe(3);
      expect(
        await contar(
          `SELECT count(*) AS n FROM reserva WHERE id_reserva_origen IS NOT NULL`,
        ),
      ).toBe(0);
    }
    // El saldo es la suma de los movimientos (RECARGA, PAGO y REINTEGRO).
    const suma: { s: string }[] = await ds.query(
      `SELECT trunc(sum(CASE WHEN tipo = 'PAGO' THEN -monto ELSE monto END))::text AS s
       FROM movimiento_financiero WHERE id_tarjeta = $1`,
      [c.tarjeta],
    );
    expect(await saldo(c.tarjeta)).toBe(suma[0].s);
  }, 60_000);
});
