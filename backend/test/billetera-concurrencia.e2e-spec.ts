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
      `SELECT 1 FROM cliente WHERE id_cliente = $1 FOR UPDATE`,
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
});
