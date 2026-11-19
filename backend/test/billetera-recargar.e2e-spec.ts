import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { hoyEnColombia } from '../src/common/validaciones/fecha-nacimiento';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { crearTarjeta } from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

interface Cuerpo {
  codigo: string;
  mensaje: string;
  errores: { campo: string; mensaje: string }[];
  tarjeta: { saldo: string; ultimos4: string; vencida: boolean };
  movimiento: {
    tipo: string;
    monto: string;
    saldoPosterior: string;
    reserva: unknown;
    fecha: string;
  };
}
const cuerpo = (r: { body: unknown }) => r.body as Cuerpo;

describe('Billetera: recargar saldo (e2e, HU-21)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let cliente: { id: string };
  let token: string;

  const recargar = (id: string, monto: unknown, t = token) =>
    request(app.getHttpServer())
      .post(`/api/billetera/tarjetas/${id}/recargas`)
      .set('Authorization', `Bearer ${t}`)
      .send({ monto });

  const saldo = async (id: string) => {
    const f: { s: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS s FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [id],
    );
    return f[0].s;
  };

  const sumaMovimientos = async (id: string) => {
    const f: { s: string }[] = await ds.query(
      `SELECT coalesce(sum(CASE WHEN tipo = 'PAGO' THEN -monto ELSE monto END), 0)::bigint::text AS s
       FROM movimiento_financiero WHERE id_tarjeta = $1`,
      [id],
    );
    return f[0].s;
  };

  const movimientos = async (id: string) => {
    const f: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM movimiento_financiero WHERE id_tarjeta = $1`,
      [id],
    );
    return Number(f[0].n);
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
    cliente = await crearCuenta(ds);
    token = firmarToken(cliente.id);
  });

  it('A21.1: recarga 100.000, el saldo es S + 100.000 y queda su RECARGA encadenada', async () => {
    const id = await crearTarjeta(ds, cliente.id, 250000);
    const r = await recargar(id, 100000);
    expect(r.status).toBe(201);
    expect(cuerpo(r).tarjeta.saldo).toBe('350000');
    expect(cuerpo(r).movimiento).toMatchObject({
      tipo: 'RECARGA',
      monto: '100000',
      saldoPosterior: '350000',
      reserva: null,
    });
    expect(JSON.stringify(r.body)).not.toMatch(/\d{16}/);
    expect(await saldo(id)).toBe('350000');
    expect(await sumaMovimientos(id)).toBe('350000');
  });

  it.each([[9999], [50000001], [10000.5], ['100000'], [null], [-10000]])(
    'A21.3: el monto %p da 400 en el campo monto y no cambia nada',
    async (monto) => {
      const id = await crearTarjeta(ds, cliente.id, 1000000);
      const r = await recargar(id, monto);
      expect(r.status).toBe(400);
      expect(cuerpo(r).errores.map((e) => e.campo)).toContain('monto');
      expect(cuerpo(r).errores[0].mensaje).toBe(
        'El monto debe estar entre $ 10.000 y $ 50.000.000.',
      );
      expect(await saldo(id)).toBe('1000000');
      expect(await movimientos(id)).toBe(1);
    },
  );

  it('A21.3: los bordes 10.000 y 50.000.000 se aceptan', async () => {
    const id = await crearTarjeta(ds, cliente.id);
    expect((await recargar(id, 10000)).status).toBe(201);
    expect((await recargar(id, 50000000)).status).toBe(201);
    expect(await saldo(id)).toBe('50010000');
  });

  it('A21.4: con saldo 999.950.000, 100.000 se rechaza con lo que falta; lo justo se acepta', async () => {
    const id = await crearTarjeta(ds, cliente.id);
    await ds.query(
      `UPDATE tarjeta_simulada SET saldo = 999950000 WHERE id_tarjeta = $1`,
      [id],
    );
    const r = await recargar(id, 100000);
    expect(r.status).toBe(409);
    expect(cuerpo(r).codigo).toBe('SALDO_MAXIMO');
    expect(cuerpo(r).mensaje).toBe(
      'La recarga supera el saldo máximo. Una tarjeta no puede tener más de $ 999.999.999. A esta tarjeta puedes sumarle hasta $ 49.999.',
    );
    expect(await saldo(id)).toBe('999950000');

    await ds.query(
      `UPDATE tarjeta_simulada SET saldo = 999900000 WHERE id_tarjeta = $1`,
      [id],
    );
    const ok = await recargar(id, 99999);
    expect(ok.status).toBe(201);
    expect(cuerpo(ok).tarjeta.saldo).toBe('999999999');
  });

  it('A21.5: una tarjeta vencida da 409 y no cambia el saldo', async () => {
    const id = await crearTarjeta(ds, cliente.id, 50000, {
      fechaVencimiento: '2020-01-31',
    });
    const r = await recargar(id, 100000);
    expect(r.status).toBe(409);
    expect(cuerpo(r)).toMatchObject({
      codigo: 'TARJETA_VENCIDA',
      mensaje: 'No se puede recargar una tarjeta vencida.',
    });
    expect(await saldo(id)).toBe('50000');
    expect(await movimientos(id)).toBe(1);
  });

  it('A21.5: la tarjeta que vence este mes todavía se recarga', async () => {
    const [a, m] = hoyEnColombia().split('-').map(Number);
    const fin = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
    const id = await crearTarjeta(ds, cliente.id, 0, { fechaVencimiento: fin });
    expect((await recargar(id, 10000)).status).toBe(201);
  });

  it('A21.6: tarjeta ajena, inexistente o id inválido dan 404 y nada cambia', async () => {
    const otro = await crearCuenta(ds);
    const ajena = await crearTarjeta(ds, otro.id, 70000);
    for (const id of [
      ajena,
      '00000000-0000-4000-8000-000000000000',
      'no-es-uuid',
    ]) {
      const r = await recargar(id, 100000);
      expect(r.status).toBe(404);
      expect(cuerpo(r).codigo).toBe('NO_ENCONTRADO');
    }
    expect(await saldo(ajena)).toBe('70000');
    expect(await movimientos(ajena)).toBe(1);
  });

  it('A21.6: un menor recibe 403 y nada cambia', async () => {
    const menor = await crearCuenta(ds, {
      fechaNacimiento: `${Number(hoyEnColombia().slice(0, 4)) - 10}-01-01`,
    });
    const id = await crearTarjeta(ds, menor.id, 20000);
    const r = await recargar(id, 100000, firmarToken(menor.id));
    expect(r.status).toBe(403);
    expect(cuerpo(r).codigo).toBe('MENOR_DE_EDAD');
    expect(await saldo(id)).toBe('20000');
  });

  it('administrador: 403; sin sesión: 401', async () => {
    const id = await crearTarjeta(ds, cliente.id);
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    expect((await recargar(id, 100000, firmarToken(admin.id))).status).toBe(
      403,
    );
    expect(
      (
        await request(app.getHttpServer())
          .post(`/api/billetera/tarjetas/${id}/recargas`)
          .send({ monto: 100000 })
      ).status,
    ).toBe(401);
  });

  it('el saldo es la suma de los movimientos tras varias recargas', async () => {
    const id = await crearTarjeta(ds, cliente.id, 30000);
    await recargar(id, 10000);
    await recargar(id, 25000);
    expect(await saldo(id)).toBe(await sumaMovimientos(id));
    expect(await saldo(id)).toBe('65000');
  });
});
