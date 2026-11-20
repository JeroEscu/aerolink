import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearItemCarrito,
  crearPromocion,
  crearReserva,
  crearTarjeta,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { nacidoHaceAnios } from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);
const ID_INEXISTENTE = '00000000-0000-4000-8000-000000000000';

interface PagoRespuesta {
  compras: {
    id: string;
    codigo: string;
    etiqueta: string;
    total: string;
    precioTiquete: string;
    fechaVencimiento: string | null;
    fechaPago: string | null;
    vuelo: { codigo: number };
  }[];
  total: string;
  tarjeta: { tipo: string; ultimos4: string };
}

describe('Pagos: reservas vigentes (e2e, HU-17 C4.4)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let idCliente: string;
  let token: string;
  let tarjeta: string;

  const pagar = (
    reservas: string[],
    idTarjeta = tarjeta,
    tk: string | null = token,
  ) => {
    const r = request(app.getHttpServer()).post('/api/pagos/reservas');
    return (tk ? r.set('Authorization', `Bearer ${tk}`) : r).send({
      idTarjeta,
      reservas,
    });
  };
  const reservada = (
    codigoVuelo: number,
    opciones: {
      tiquetes?: number;
      precio?: number;
      vencimiento?: Date;
      estado?: EstadoReserva;
      cliente?: string;
      porcentaje?: number;
    } = {},
  ) =>
    crearReserva(ds, {
      codigoVuelo,
      idCliente: opciones.cliente ?? idCliente,
      estado: opciones.estado ?? EstadoReserva.RESERVADA,
      fechaVencimiento:
        (opciones.estado ?? EstadoReserva.RESERVADA) === EstadoReserva.RESERVADA
          ? (opciones.vencimiento ?? enHoras(10))
          : undefined,
      tiquetes: Array.from({ length: opciones.tiquetes ?? 1 }, () => ({
        clase: Clase.ECONOMICA,
        precioPagado: opciones.precio ?? 100000,
        porcentajeDescuento: opciones.porcentaje ?? 0,
      })),
    });
  const saldoDe = async (id = tarjeta): Promise<string> => {
    const f: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [id],
    );
    return f[0].saldo;
  };
  const estados = async (): Promise<string[]> => {
    const f: { estado: string }[] = await ds.query(
      `SELECT estado FROM reserva ORDER BY codigo_reserva`,
    );
    return f.map((x) => x.estado);
  };
  const pagos = (): Promise<
    { id_reserva: string; monto: string; saldo_posterior: string }[]
  > =>
    ds.query(
      `SELECT id_reserva, trunc(monto)::text AS monto, trunc(saldo_posterior)::text AS saldo_posterior
       FROM movimiento_financiero WHERE tipo = 'PAGO' ORDER BY numero`,
    );
  const otroCliente = async () =>
    (await crearCuenta(ds, { fechaNacimiento: nacidoHaceAnios(30) })).id;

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
    const cliente = await crearCuenta(ds, {
      fechaNacimiento: nacidoHaceAnios(30),
    });
    idCliente = cliente.id;
    token = firmarToken(cliente.id);
    tarjeta = await crearTarjeta(ds, idCliente, 1_000_000);
  });

  it('C4.4: paga una reserva conservando código, creación y vencimiento; el PAGO es la suma de sus tiquetes', async () => {
    const v = await crearVuelo(ds);
    const res = await reservada(v.codigo, { tiquetes: 2, precio: 150000 });
    const antes: { fecha_creacion: Date; fecha_vencimiento: Date }[] =
      await ds.query(`SELECT fecha_creacion, fecha_vencimiento FROM reserva`);
    const r = await pagar([res.id]);
    expect(r.status).toBe(201);
    const c = r.body as PagoRespuesta;
    expect(c.total).toBe('300000');
    expect(c.compras).toHaveLength(1);
    expect(c.compras[0]).toMatchObject({
      id: res.id,
      codigo: res.codigo,
      etiqueta: 'PAGADA',
      total: '300000',
    });
    expect(c.compras[0].fechaPago).not.toBeNull();
    const despues: {
      estado: string;
      fecha_creacion: Date;
      fecha_vencimiento: Date;
      fecha_pago: Date;
      codigo_reserva: string;
    }[] = await ds.query(`SELECT * FROM reserva`);
    expect(despues[0].estado).toBe('PAGADA');
    expect(despues[0].codigo_reserva).toBe(res.codigo);
    expect(despues[0].fecha_creacion).toEqual(antes[0].fecha_creacion);
    expect(despues[0].fecha_vencimiento).toEqual(antes[0].fecha_vencimiento);
    expect(despues[0].fecha_pago).not.toBeNull();
    expect(await pagos()).toEqual([
      { id_reserva: res.id, monto: '300000', saldo_posterior: '700000' },
    ]);
    expect(await saldoDe()).toBe('700000');
  });

  it('C4.4: paga dos reservas (ida y vuelta) con una tarjeta y saldos encadenados por código de vuelo', async () => {
    const ida = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
    });
    const vuelta = await crearVuelo(ds, {
      origen: 'Medellín',
      destino: 'Bogotá',
    });
    const rVuelta = await reservada(vuelta.codigo, { precio: 120000 });
    const rIda = await reservada(ida.codigo, { precio: 100000 });
    const r = await pagar([rVuelta.id, rIda.id]);
    expect(r.status).toBe(201);
    const c = r.body as PagoRespuesta;
    expect(c.total).toBe('220000');
    expect(c.compras.map((x) => x.id)).toEqual([rIda.id, rVuelta.id]);
    expect(await pagos()).toEqual([
      { id_reserva: rIda.id, monto: '100000', saldo_posterior: '900000' },
      { id_reserva: rVuelta.id, monto: '120000', saldo_posterior: '780000' },
    ]);
    expect(await estados()).toEqual(['PAGADA', 'PAGADA']);
  });

  it('J10, X17: cobra el precio congelado aunque la promoción ya no exista o haya cambiado', async () => {
    const v = await crearVuelo(ds, {
      costoEconomica: 200000,
      costoPrimera: 400000,
    });
    const promo = await crearPromocion(ds, v.codigo, 50, false);
    expect(promo).toBeDefined();
    const res = await reservada(v.codigo, { precio: 180000, porcentaje: 10 });
    const r = await pagar([res.id]);
    expect(r.status).toBe(201);
    expect((r.body as PagoRespuesta).total).toBe('180000');
    expect(await saldoDe()).toBe('820000');
  });

  it('C4.4: una reserva vencida (aunque la tarea no haya corrido) o ya marcada VENCIDA: 409 RESERVA_VENCIDA', async () => {
    const v = await crearVuelo(ds);
    const sinTarea = await reservada(v.codigo, { vencimiento: enHoras(-1) });
    const marcada = await reservada(v.codigo, {
      estado: EstadoReserva.VENCIDA,
    });
    for (const res of [sinTarea, marcada]) {
      const r = await pagar([res.id]);
      expect(r.status).toBe(409);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('RESERVA_VENCIDA');
      expect(e.mensaje).toMatch(
        new RegExp(
          `^La reserva ${res.codigo} ya venció\\. Superó su plazo de pago \\(\\d{2}/\\d{2}/\\d{4} a las \\d{2}:\\d{2}\\)\\.$`,
        ),
      );
    }
    expect(await saldoDe()).toBe('1000000');
    expect(await pagos()).toHaveLength(0);
    expect((await estados()).sort()).toEqual(['RESERVADA', 'VENCIDA']);
  });

  it('C4.4: una reserva ya pagada o cancelada: 409 RESERVA_NO_PAGABLE', async () => {
    const v = await crearVuelo(ds);
    const pagada = await reservada(v.codigo, { estado: EstadoReserva.PAGADA });
    const cancelada = await reservada(v.codigo, {
      estado: EstadoReserva.CANCELADA,
    });
    for (const res of [pagada, cancelada]) {
      const r = await pagar([res.id]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('RESERVA_NO_PAGABLE');
      expect((r.body as CuerpoError).mensaje).toBe(
        `La reserva ${res.codigo} ya no se puede pagar.`,
      );
    }
    expect(await pagos()).toHaveLength(0);
  });

  it('si una de dos no se puede pagar no se paga ninguna', async () => {
    const a = await crearVuelo(ds);
    const b = await crearVuelo(ds);
    const buena = await reservada(a.codigo);
    const mala = await reservada(b.codigo, { vencimiento: enHoras(-1) });
    const r = await pagar([buena.id, mala.id]);
    expect(r.status).toBe(409);
    expect(await saldoDe()).toBe('1000000');
    expect(await pagos()).toHaveLength(0);
    expect((await estados()).sort()).toEqual(['RESERVADA', 'RESERVADA']);
  });

  it('una reserva ajena, inexistente o un ítem del carrito: 404', async () => {
    const v = await crearVuelo(ds);
    const ajena = await reservada(v.codigo, { cliente: await otroCliente() });
    const item = await crearItemCarrito(ds, {
      codigoVuelo: v.codigo,
      idCliente,
    });
    for (const id of [ajena.id, ID_INEXISTENTE, item]) {
      const r = await pagar([id]);
      expect(r.status).toBe(404);
      expect((r.body as CuerpoError).codigo).toBe('NO_ENCONTRADO');
    }
    expect((await estados()).sort()).toEqual(['EN_CARRITO', 'RESERVADA']);
  });

  it('saldo insuficiente, tarjeta vencida y tarjeta ajena', async () => {
    const v = await crearVuelo(ds);
    const res = await reservada(v.codigo, { precio: 300000 });
    const pobre = await crearTarjeta(ds, idCliente, 100000);
    const r1 = await pagar([res.id], pobre);
    expect((r1.body as CuerpoError).codigo).toBe('SALDO_INSUFICIENTE');
    expect((r1.body as CuerpoError).mensaje).toContain('$ 200.000');
    const vencida = await crearTarjeta(ds, idCliente, 1_000_000, {
      fechaVencimiento: '2020-01-31',
    });
    const r2 = await pagar([res.id], vencida);
    expect((r2.body as CuerpoError).codigo).toBe('TARJETA_VENCIDA');
    const ajena = await crearTarjeta(ds, await otroCliente(), 1_000_000);
    const r3 = await pagar([res.id], ajena);
    expect(r3.status).toBe(404);
    expect(await estados()).toEqual(['RESERVADA']);
    expect(await pagos()).toHaveLength(0);
  });

  it('J3: con 4 tiquetes ya pagados en el vuelo y una reserva de 2: 409 LIMITE_TIQUETES', async () => {
    const v = await crearVuelo(ds);
    await reservada(v.codigo, { estado: EstadoReserva.PAGADA, tiquetes: 4 });
    const res = await reservada(v.codigo, { tiquetes: 2 });
    const r = await pagar([res.id]);
    expect(r.status).toBe(409);
    expect((r.body as CuerpoError).codigo).toBe('LIMITE_TIQUETES');
    expect((r.body as CuerpoError).mensaje).toContain(
      'Ya tienes 4 tiquetes comprados',
    );
  });

  it('J7: si el vuelo ya cerró la venta aunque la reserva siga vigente: 409 VUELO_NO_DISPONIBLE', async () => {
    const v = await crearVuelo(ds, { salida: enHoras(0.5) });
    const res = await reservada(v.codigo, { vencimiento: enHoras(10) });
    const r = await pagar([res.id]);
    expect(r.status).toBe(409);
    expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
    expect(await pagos()).toHaveLength(0);
  });

  it('un cliente menor de edad recibe 403 MENOR_DE_EDAD', async () => {
    const menor = await crearCuenta(ds, {
      fechaNacimiento: nacidoHaceAnios(10),
    });
    const r = await pagar([ID_INEXISTENTE], tarjeta, firmarToken(menor.id));
    expect(r.status).toBe(403);
    expect((r.body as CuerpoError).codigo).toBe('MENOR_DE_EDAD');
  });

  it('400 de validación y accesos 401 y 403', async () => {
    const r = await pagar([]);
    expect(r.status).toBe(400);
    expect((await pagar([ID_INEXISTENTE, ID_INEXISTENTE])).status).toBe(400);
    expect((await pagar(['abc'])).status).toBe(400);
    expect((await pagar([ID_INEXISTENTE], tarjeta, null)).status).toBe(401);
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    expect(
      (await pagar([ID_INEXISTENTE], tarjeta, firmarToken(admin.id))).status,
    ).toBe(403);
  });
});
