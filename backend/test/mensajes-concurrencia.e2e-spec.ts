import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { bloquearFila, esperarBloqueados } from './utilidades/barrera-bloqueo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

describe('Mensajería: concurrencia (e2e, PRU-7)', () => {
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

  it('(b) con 2 pendientes, dos envíos simultáneos dejan 3: un 201 y un 409 LIMITE_MENSAJES_PENDIENTES', async () => {
    const cliente = await crearCuenta(ds);
    const token = firmarToken(cliente.id);
    for (const n of [1, 2]) {
      await ds.query(
        `INSERT INTO mensaje (id_cliente, contenido, estado) VALUES ($1, $2, 'PENDIENTE')`,
        [cliente.id, `Pendiente ${n}`],
      );
    }

    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM cliente WHERE id_cliente = $1 FOR NO KEY UPDATE`,
      [cliente.id],
    );
    let respuestas;
    try {
      // `.then` envía la petición sin esperar su respuesta.
      const lanzar = (contenido: string) =>
        request(app.getHttpServer())
          .post('/api/mensajes')
          .set('Authorization', `Bearer ${token}`)
          .send({ contenido })
          .then((r) => r);
      const a = lanzar('Envío A');
      const b = lanzar('Envío B');
      await esperarBloqueados(ds, 2);
      await barrera.soltar();
      respuestas = await Promise.all([a, b]);
    } finally {
      await barrera.soltar();
    }

    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    const rechazada = respuestas.find((r) => r.status === 409);
    expect((rechazada?.body as { codigo: string }).codigo).toBe(
      'LIMITE_MENSAJES_PENDIENTES',
    );
    const pendientes: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM mensaje
       WHERE id_cliente = $1 AND estado = 'PENDIENTE'`,
      [cliente.id],
    );
    expect(pendientes[0].n).toBe('3');
  }, 60_000);
});
