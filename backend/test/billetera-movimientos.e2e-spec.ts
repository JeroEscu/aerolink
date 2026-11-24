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

interface Mov {
  id: string;
  tipo: string;
  monto: string;
  fecha: string;
  saldoPosterior: string;
  reserva: {
    id: string;
    codigo: string;
    origen: string;
    destino: string;
  } | null;
}
interface Pagina {
  elementos: Mov[];
  total: number;
  pagina: number;
  tamano: number;
  codigo?: string;
  errores?: { campo: string }[];
}
const cuerpo = (r: { body: unknown }) => r.body as Pagina;

describe('Billetera: movimientos (e2e, HU-22)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let cliente: { id: string };
  let token: string;
  let tarjeta: string;
  let codigoReserva: string;
  let idReserva: string;

  const pedir = (id: string, consulta = '', t = token) =>
    request(app.getHttpServer())
      .get(`/api/billetera/tarjetas/${id}/movimientos${consulta}`)
      .set('Authorization', `Bearer ${t}`);

  /**
   * 23 movimientos: 20 recargas de 10.000 antiguas, una de 1.000.000, un PAGO de
   * 300.000 y un REINTEGRO de 100.000 llegado después de vencer la tarjeta.
   */
  async function montar(): Promise<void> {
    tarjeta = await crearTarjeta(ds, cliente.id);
    let saldo = 0;
    for (let i = 1; i <= 20; i++) {
      saldo += 10000;
      await ds.query(
        `INSERT INTO movimiento_financiero (id_tarjeta, tipo, monto, saldo_posterior, fecha)
         VALUES ($1, 'RECARGA', 10000, $2, now() - ($3 || ' minutes')::interval)`,
        [tarjeta, saldo, String(60 - i)],
      );
    }
    saldo += 1000000;
    await ds.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, tipo, monto, saldo_posterior, fecha)
       VALUES ($1, 'RECARGA', 1000000, $2, now() - interval '10 minutes')`,
      [tarjeta, saldo],
    );
    await ds.query(
      `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
      [tarjeta, saldo],
    );
    const vuelo = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: new Date(Date.now() + 5 * 24 * 3_600_000),
    });
    const reserva = await crearReserva(ds, {
      codigoVuelo: vuelo.codigo,
      idCliente: cliente.id,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjeta,
      tiquetes: [
        { clase: Clase.ECONOMICA, precioPagado: 100000 },
        { clase: Clase.ECONOMICA, precioPagado: 200000 },
      ],
    });
    codigoReserva = reserva.codigo;
    idReserva = reserva.id;
    saldo -= 300000;
    // La tarjeta vence y después llega un reintegro (W4).
    await ds.query(
      `UPDATE tarjeta_simulada SET fecha_vencimiento = '2020-01-31' WHERE id_tarjeta = $1`,
      [tarjeta],
    );
    saldo += 100000;
    await ds.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior)
       VALUES ($1, $2, 'REINTEGRO', 100000, $3)`,
      [tarjeta, reserva.id, saldo],
    );
    await ds.query(
      `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
      [tarjeta, saldo],
    );
  }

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
    await montar();
  });

  it('A22.2: del más reciente al más antiguo, de 10 en 10, con sus campos', async () => {
    const p1 = cuerpo(await pedir(tarjeta));
    expect(p1).toMatchObject({ total: 23, pagina: 1, tamano: 10 });
    expect(p1.elementos).toHaveLength(10);
    const orden: { id_movimiento: string }[] = await ds.query(
      `SELECT id_movimiento FROM movimiento_financiero WHERE id_tarjeta = $1
       ORDER BY fecha DESC, numero DESC`,
      [tarjeta],
    );
    const todos = [
      ...p1.elementos,
      ...cuerpo(await pedir(tarjeta, '?pagina=2')).elementos,
      ...cuerpo(await pedir(tarjeta, '?pagina=3')).elementos,
    ];
    expect(todos.map((m) => m.id)).toEqual(orden.map((o) => o.id_movimiento));
    expect(cuerpo(await pedir(tarjeta, '?pagina=3')).elementos).toHaveLength(3);
    expect(p1.elementos[0]).toMatchObject({
      tipo: 'REINTEGRO',
      monto: '100000',
      saldoPosterior: '1000000',
    });
    expect(p1.elementos[0].fecha).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    expect(p1.elementos[1]).toMatchObject({ tipo: 'PAGO', monto: '300000' });
  });

  it('A22.3: el filtro por tipo reduce el total y la paginación', async () => {
    const r = cuerpo(await pedir(tarjeta, '?tipo=RECARGA'));
    expect(r.total).toBe(21);
    expect(r.elementos).toHaveLength(10);
    expect(r.elementos.every((m) => m.tipo === 'RECARGA')).toBe(true);
    expect(
      cuerpo(await pedir(tarjeta, '?tipo=RECARGA&pagina=3')).elementos,
    ).toHaveLength(1);
    expect(cuerpo(await pedir(tarjeta, '?tipo=PAGO')).total).toBe(1);
    expect(cuerpo(await pedir(tarjeta, '?tipo=REINTEGRO')).total).toBe(1);
  });

  it('A22.4: PAGO y REINTEGRO traen código y ruta; la RECARGA, null', async () => {
    const r = cuerpo(await pedir(tarjeta));
    const reserva = {
      id: idReserva,
      codigo: codigoReserva,
      origen: 'Bogotá',
      destino: 'Medellín',
    };
    expect(r.elementos[0].reserva).toEqual(reserva);
    expect(r.elementos[1].reserva).toEqual(reserva);
    expect(r.elementos[2].tipo).toBe('RECARGA');
    expect(r.elementos[2].reserva).toBeNull();
  });

  it('019 H2.8: el detalle del viaje de un PAGO y de un REINTEGRO da 200, también con el vuelo ya realizado', async () => {
    const detalle = (id: string) =>
      request(app.getHttpServer())
        .get(`/api/reservas/${id}`)
        .set('Authorization', `Bearer ${token}`);
    const r = cuerpo(await pedir(tarjeta));
    const enlaces = r.elementos
      .filter((m) => m.tipo === 'PAGO' || m.tipo === 'REINTEGRO')
      .map((m) => m.reserva!.id);
    expect(enlaces).toHaveLength(2);
    for (const id of enlaces) {
      const ok = await detalle(id);
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ id: idReserva, etiqueta: 'PAGADA' });
    }
    await ds.query(
      `UPDATE vuelo SET estado = 'REALIZADO'
       WHERE codigo_vuelo = (SELECT codigo_vuelo FROM reserva WHERE id_reserva = $1)`,
      [idReserva],
    );
    const realizado = await detalle(idReserva);
    expect(realizado.status).toBe(200);
    expect(realizado.body).toMatchObject({ etiqueta: 'REALIZADA' });
    expect(
      (realizado.body as { movimientos: { tipo: string }[] }).movimientos.map(
        (m) => m.tipo,
      ),
    ).toEqual(['PAGO', 'REINTEGRO']);
  });

  it('A22.6: el REINTEGRO posterior al vencimiento aparece y el saldo lo incluye', async () => {
    const lista = await request(app.getHttpServer())
      .get('/api/billetera')
      .set('Authorization', `Bearer ${token}`);
    const t = (
      lista.body as {
        tarjetas: { id: string; vencida: boolean; saldo: string }[];
      }
    ).tarjetas[0];
    expect(t.vencida).toBe(true);
    expect(t.saldo).toBe('1000000');
    expect(
      cuerpo(await pedir(tarjeta, '?tipo=REINTEGRO')).elementos[0],
    ).toMatchObject({
      monto: '100000',
    });
  });

  it('A22.7: el saldo es la suma de los movimientos y el saldo_posterior del más reciente', async () => {
    const f: { s: string; saldo: string }[] = await ds.query(
      `SELECT sum(CASE WHEN m.tipo = 'PAGO' THEN -m.monto ELSE m.monto END)::bigint::text AS s,
              trunc(t.saldo)::text AS saldo
       FROM movimiento_financiero m JOIN tarjeta_simulada t USING (id_tarjeta)
       WHERE m.id_tarjeta = $1 GROUP BY t.saldo`,
      [tarjeta],
    );
    expect(f[0].s).toBe(f[0].saldo);
    expect(cuerpo(await pedir(tarjeta)).elementos[0].saldoPosterior).toBe(
      f[0].saldo,
    );
  });

  it('A22.7: una tarjeta ajena, inexistente o con id inválido da 404', async () => {
    const otro = await crearCuenta(ds);
    for (const id of [
      tarjeta,
      '00000000-0000-4000-8000-000000000000',
      'no-es-uuid',
    ]) {
      const t = id === tarjeta ? firmarToken(otro.id) : token;
      const r = await pedir(id, '', t);
      expect(r.status).toBe(404);
      expect(cuerpo(r).codigo).toBe('NO_ENCONTRADO');
    }
  });

  it('una página fuera de rango devuelve elementos vacíos con el total', async () => {
    const r = cuerpo(await pedir(tarjeta, '?pagina=9'));
    expect(r).toMatchObject({
      elementos: [],
      total: 23,
      pagina: 9,
      tamano: 10,
    });
  });

  it.each([['?tipo=OTRO'], ['?pagina=0'], ['?pagina=abc'], ['?extra=1']])(
    'la consulta %s da 400',
    async (consulta) => {
      const r = await pedir(tarjeta, consulta);
      expect(r.status).toBe(400);
      expect(cuerpo(r).codigo).toBe('VALIDACION');
    },
  );

  it('una tarjeta sin movimientos da una página vacía', async () => {
    const vacia = await crearTarjeta(ds, cliente.id);
    expect(cuerpo(await pedir(vacia))).toMatchObject({
      elementos: [],
      total: 0,
    });
  });

  it('un menor consulta sus movimientos sin error; administrador 403; sin sesión 401', async () => {
    const menor = await crearCuenta(ds, { fechaNacimiento: '2020-01-01' });
    const suya = await crearTarjeta(ds, menor.id);
    expect((await pedir(suya, '', firmarToken(menor.id))).status).toBe(200);
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    expect((await pedir(tarjeta, '', firmarToken(admin.id))).status).toBe(403);
    expect(
      (
        await request(app.getHttpServer()).get(
          `/api/billetera/tarjetas/${tarjeta}/movimientos`,
        )
      ).status,
    ).toBe(401);
  });

  it('ninguna respuesta lleva el número completo', async () => {
    expect(JSON.stringify((await pedir(tarjeta)).body)).not.toMatch(/\d{16}/);
  });
});
