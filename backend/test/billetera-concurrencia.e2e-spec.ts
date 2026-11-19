import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { hoyEnColombia } from '../src/common/validaciones/fecha-nacimiento';
import { bloquearFila, esperarBloqueados } from './utilidades/barrera-bloqueo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { crearTarjeta } from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const ANIO = Number(hoyEnColombia().slice(0, 4));

const tarjetaNueva = (numero: string) => ({
  tipo: 'DEBITO',
  numero,
  mesVencimiento: 12,
  anioVencimiento: ANIO + 2,
  titular: 'Camila Rojas',
});

describe('Billetera: concurrencia (e2e, PRU-7)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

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
  });

  it('A20.6: con 4 vigentes, dos registros simultáneos de números distintos dejan 5 vigentes: un 201 y un 409 LIMITE_TARJETAS', async () => {
    const cliente = await crearCuenta(ds);
    const token = firmarToken(cliente.id);
    for (let i = 0; i < 4; i++) {
      await crearTarjeta(ds, cliente.id);
    }

    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM cliente WHERE id_cliente = $1 FOR NO KEY UPDATE`,
      [cliente.id],
    );
    let respuestas;
    try {
      // `.then` envía la petición sin esperar su respuesta.
      const lanzar = (numero: string) =>
        request(app.getHttpServer())
          .post('/api/billetera/tarjetas')
          .set('Authorization', `Bearer ${token}`)
          .send(tarjetaNueva(numero))
          .then((r) => r);
      const a = lanzar('5100000000000001');
      const b = lanzar('5100000000000002');
      await esperarBloqueados(ds, 2);
      await barrera.soltar();
      respuestas = await Promise.all([a, b]);
    } finally {
      await barrera.soltar();
    }

    const estados = respuestas.map((r) => r.status).sort();
    expect(estados).toEqual([201, 409]);
    const rechazada = respuestas.find((r) => r.status === 409);
    expect((rechazada?.body as { codigo: string }).codigo).toBe(
      'LIMITE_TARJETAS',
    );
    const total: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM tarjeta_simulada
       WHERE id_cliente = $1 AND fecha_vencimiento >= $2::date`,
      [cliente.id, hoyEnColombia()],
    );
    expect(total[0].n).toBe('5');
  }, 60_000);

  describe('A21.7: dos recargas simultáneas a la misma tarjeta', () => {
    const lanzarRecargas = async (
      token: string,
      idTarjeta: string,
      montos: [number, number],
    ) => {
      const barrera = await bloquearFila(
        ds,
        `SELECT 1 FROM tarjeta_simulada WHERE id_tarjeta = $1 FOR UPDATE`,
        [idTarjeta],
      );
      try {
        const lanzar = (monto: number) =>
          request(app.getHttpServer())
            .post(`/api/billetera/tarjetas/${idTarjeta}/recargas`)
            .set('Authorization', `Bearer ${token}`)
            .send({ monto })
            .then((r) => r);
        const a = lanzar(montos[0]);
        const b = lanzar(montos[1]);
        await esperarBloqueados(ds, 2);
        await barrera.soltar();
        return await Promise.all([a, b]);
      } finally {
        await barrera.soltar();
      }
    };

    const saldoDe = async (id: string) => {
      const s: { s: string }[] = await ds.query(
        `SELECT trunc(saldo)::text AS s FROM tarjeta_simulada WHERE id_tarjeta = $1`,
        [id],
      );
      return s[0].s;
    };

    it('(a) dos 201, saldo S + a + b y saldo_posterior encadenado por numero', async () => {
      const cliente = await crearCuenta(ds);
      const idTarjeta = await crearTarjeta(ds, cliente.id, 500000);
      const r = await lanzarRecargas(
        firmarToken(cliente.id),
        idTarjeta,
        [100000, 250000],
      );
      expect(r.map((x) => x.status)).toEqual([201, 201]);
      expect(await saldoDe(idTarjeta)).toBe('850000');
      const movs: { monto: string; saldo_posterior: string }[] = await ds.query(
        `SELECT trunc(monto)::text AS monto, trunc(saldo_posterior)::text AS saldo_posterior
           FROM movimiento_financiero WHERE id_tarjeta = $1 ORDER BY numero`,
        [idTarjeta],
      );
      expect(movs).toHaveLength(3);
      let corriente = 0n;
      for (const m of movs) {
        corriente += BigInt(m.monto);
        expect(m.saldo_posterior).toBe(corriente.toString());
      }
      expect(corriente.toString()).toBe('850000');
    }, 60_000);

    it('(b) con saldo 999.900.000 y dos de 60.000, uno es 201 y el otro 409 SALDO_MAXIMO', async () => {
      const cliente = await crearCuenta(ds);
      const idTarjeta = await crearTarjeta(ds, cliente.id);
      await ds.query(
        `UPDATE tarjeta_simulada SET saldo = 999900000 WHERE id_tarjeta = $1`,
        [idTarjeta],
      );
      const r = await lanzarRecargas(
        firmarToken(cliente.id),
        idTarjeta,
        [60000, 60000],
      );
      expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
      expect(
        (r.find((x) => x.status === 409)?.body as { codigo: string }).codigo,
      ).toBe('SALDO_MAXIMO');
      expect(await saldoDe(idTarjeta)).toBe('999960000');
      const n: { n: string }[] = await ds.query(
        `SELECT count(*)::text AS n FROM movimiento_financiero WHERE id_tarjeta = $1`,
        [idTarjeta],
      );
      expect(n[0].n).toBe('1');
    }, 60_000);
  });
});
