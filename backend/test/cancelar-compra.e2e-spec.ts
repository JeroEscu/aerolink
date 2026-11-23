import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreoService } from '../src/correo/correo.service';
import { DisponibilidadService } from '../src/vuelos/disponibilidad.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearItemCarrito,
  crearReserva,
  crearTarjeta,
  crearViajero,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import {
  nacidoHaceAnios,
  ocuparCupos,
  viajeroValido,
} from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);
const ID_INEXISTENTE = '00000000-0000-4000-8000-000000000000';

interface RespuestaCancelacion {
  compra: { id: string; codigo: string; etiqueta: string; esCompra: boolean };
  reintegro: {
    monto: string;
    tarjeta: { tipo: string; ultimos4: string };
  };
}

interface Reintegro {
  id_reserva: string;
  id_tarjeta: string;
  monto: string;
  saldo_posterior: string;
}

/**
 * Cancelar compra (e2e, HU-18, H1.3 a H1.7): reintegro del 100 % a la tarjeta
 * del PAGO, cupos liberados, rechazos sin cambios de saldo y correos en modo
 * `memoria`.
 */
describe('Compras: cancelar compra (e2e, HU-18)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let idCliente: string;
  let token: string;
  let tarjeta: string;

  const cancelar = (id: string, tk: string | null = token) => {
    const r = request(app.getHttpServer()).post(
      `/api/compras/${id}/cancelacion`,
    );
    return tk ? r.set('Authorization', `Bearer ${tk}`) : r;
  };
  const get = (ruta: string, tk: string | null = token) => {
    const r = request(app.getHttpServer()).get(ruta);
    return tk ? r.set('Authorization', `Bearer ${tk}`) : r;
  };
  const saldoDe = async (id = tarjeta): Promise<string> => {
    const f: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [id],
    );
    return f[0].saldo;
  };
  const ultimos4De = async (id = tarjeta): Promise<string> => {
    const f: { u: string }[] = await ds.query(
      `SELECT right(numero, 4) AS u FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [id],
    );
    return f[0].u;
  };
  const reintegros = (): Promise<Reintegro[]> =>
    ds.query(
      `SELECT id_reserva, id_tarjeta, trunc(monto)::text AS monto,
              trunc(saldo_posterior)::text AS saldo_posterior
       FROM movimiento_financiero WHERE tipo = 'REINTEGRO' ORDER BY numero`,
    );
  const filaDe = async (id: string) => {
    const f: { estado: string; fecha_cancelacion: Date | null }[] =
      await ds.query(
        `SELECT estado, fecha_cancelacion FROM reserva WHERE id_reserva = $1`,
        [id],
      );
    return f[0];
  };

  /** Compra PAGADA del cliente, con su PAGO descontado de la tarjeta. */
  const comprar = (
    opciones: {
      codigoVuelo?: number;
      precios?: number[];
      idTarjeta?: string;
      idsViajero?: string[];
      cliente?: string;
      estado?: EstadoReserva;
    } = {},
  ) =>
    crearReserva(ds, {
      codigoVuelo: opciones.codigoVuelo ?? 0,
      idCliente: opciones.cliente ?? idCliente,
      estado: opciones.estado ?? EstadoReserva.PAGADA,
      fechaVencimiento:
        opciones.estado === EstadoReserva.RESERVADA ? enHoras(10) : undefined,
      tiquetes: (opciones.precios ?? [100000, 100000]).map((precioPagado) => ({
        clase: Clase.ECONOMICA,
        precioPagado,
      })),
      idTarjeta:
        (opciones.estado ?? EstadoReserva.PAGADA) === EstadoReserva.PAGADA
          ? (opciones.idTarjeta ?? tarjeta)
          : undefined,
      idsViajero: opciones.idsViajero,
    });

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
    const c = await crearCuenta(ds, {
      fechaNacimiento: nacidoHaceAnios(30),
      correo: 'camila@correo.co',
    });
    idCliente = c.id;
    token = firmarToken(c.id);
    tarjeta = await crearTarjeta(ds, idCliente, 1_000_000, { tipo: 'DEBITO' });
  });

  describe('H1.3: cancelar con éxito', () => {
    it('deja la reserva CANCELADA con su fecha, un único REINTEGRO con su saldo_posterior y el saldo de la tarjeta subido', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(72) });
      const compra = await comprar({ codigoVuelo: v.codigo });
      expect(await saldoDe()).toBe('800000');

      const res = await cancelar(compra.id);
      expect(res.status).toBe(200);
      const cuerpo = res.body as RespuestaCancelacion;
      expect(cuerpo.compra).toMatchObject({
        id: compra.id,
        codigo: compra.codigo,
        etiqueta: 'CANCELADA',
        esCompra: true,
      });
      expect(cuerpo.reintegro).toEqual({
        monto: '200000',
        tarjeta: { tipo: 'DEBITO', ultimos4: await ultimos4De() },
      });

      const fila = await filaDe(compra.id);
      expect(fila.estado).toBe('CANCELADA');
      expect(fila.fecha_cancelacion).not.toBeNull();
      expect(await reintegros()).toEqual([
        {
          id_reserva: compra.id,
          id_tarjeta: tarjeta,
          monto: '200000',
          saldo_posterior: '1000000',
        },
      ]);
      expect(await saldoDe()).toBe('1000000');
    });

    it('el monto es la suma de los precio_pagado de los tiquetes', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(72) });
      const compra = await comprar({
        codigoVuelo: v.codigo,
        precios: [189000, 211000, 90000],
      });
      const res = await cancelar(compra.id);
      expect(res.status).toBe(200);
      expect((res.body as RespuestaCancelacion).reintegro.monto).toBe('490000');
      expect((await reintegros())[0].monto).toBe('490000');
    });

    it('sale de Compras y libera los cupos: se puede volver a comprar con los mismos viajeros (J3, J4)', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(72) });
      const otro = await crearCuenta(ds);
      await ocuparCupos(ds, v.codigo, Clase.ECONOMICA, 123, otro.id);
      const viajeros = [
        viajeroValido({ documento: '555111', nombres: 'Ana' }),
        viajeroValido({ documento: '555222', nombres: 'Luis' }),
      ];
      const idsViajero = [
        await crearViajero(ds, {
          tipoDocumento: 'CEDULA_CIUDADANIA',
          documento: '555111',
          idCliente: null,
        }),
        await crearViajero(ds, {
          tipoDocumento: 'CEDULA_CIUDADANIA',
          documento: '555222',
          idCliente: null,
        }),
      ];
      const compra = await comprar({ codigoVuelo: v.codigo, idsViajero });
      const disponibilidad = app.get(DisponibilidadService);
      expect((await disponibilidad.cuposDisponibles(v.codigo)).ECONOMICA).toBe(
        0,
      );
      const pagarDeNuevo = () =>
        request(app.getHttpServer())
          .post('/api/pagos/directo')
          .set('Authorization', `Bearer ${token}`)
          .send({
            idTarjeta: tarjeta,
            vuelos: [
              {
                codigo: v.codigo,
                clase: 'ECONOMICA',
                precioTiquete: '100000',
              },
            ],
            viajeros,
          });
      // Con la compra viva, J4 los rechaza.
      expect((await pagarDeNuevo()).status).toBe(409);

      expect((await cancelar(compra.id)).status).toBe(200);
      expect((await disponibilidad.cuposDisponibles(v.codigo)).ECONOMICA).toBe(
        2,
      );
      const lista = await get('/api/compras');
      expect((lista.body as { total: number }).total).toBe(0);
      expect((await pagarDeNuevo()).status).toBe(201);
    });
  });

  describe('H1.4 y H1.5: a qué tarjeta va el reintegro', () => {
    it('H1.4: una tarjeta vencida igual recibe el reintegro (W4)', async () => {
      const vencida = await crearTarjeta(ds, idCliente, 500_000, {
        fechaVencimiento: '2020-01-31',
      });
      const v = await crearVuelo(ds, { salida: enHoras(72) });
      const compra = await comprar({
        codigoVuelo: v.codigo,
        idTarjeta: vencida,
      });
      expect(await saldoDe(vencida)).toBe('300000');
      const res = await cancelar(compra.id);
      expect(res.status).toBe(200);
      expect(await saldoDe(vencida)).toBe('500000');
      expect(await saldoDe()).toBe('1000000');
      const movs = await reintegros();
      expect(movs).toHaveLength(1);
      expect(movs[0].id_tarjeta).toBe(vencida);
      expect(
        (res.body as RespuestaCancelacion).reintegro.tarjeta.ultimos4,
      ).toBe(await ultimos4De(vencida));
    });

    it('H1.5: una compra derivada de la fuerza mayor reintegra a la tarjeta del PAGO de la reserva de origen, a su nombre', async () => {
      const otraTarjeta = await crearTarjeta(ds, idCliente, 1_000_000);
      const cancelado = await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO });
      const origen = await comprar({
        codigoVuelo: cancelado.codigo,
        precios: [100000],
        idTarjeta: otraTarjeta,
      });
      const nuevo = await crearVuelo(ds, { salida: enHoras(72) });
      const derivada = await crearReserva(ds, {
        codigoVuelo: nuevo.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [
          { clase: Clase.ECONOMICA, precioPagado: 60000 },
          { clase: Clase.ECONOMICA, precioPagado: 40000 },
        ],
        idReservaOrigen: origen.id,
      });
      expect(await saldoDe(otraTarjeta)).toBe('900000');

      const res = await cancelar(derivada.id);
      expect(res.status).toBe(200);
      expect(await saldoDe(otraTarjeta)).toBe('1000000');
      expect(await saldoDe()).toBe('1000000');
      expect(await reintegros()).toEqual([
        {
          id_reserva: derivada.id,
          id_tarjeta: otraTarjeta,
          monto: '100000',
          saldo_posterior: '1000000',
        },
      ]);
      expect((await filaDe(derivada.id)).estado).toBe('CANCELADA');
    });
  });

  describe('H1.6: rechazos sin cambios', () => {
    /** El saldo, los movimientos y la fila de la reserva quedan como estaban. */
    const sinCambios = async (id: string, estado: string) => {
      expect(await reintegros()).toHaveLength(0);
      expect((await filaDe(id)).estado).toBe(estado);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    };

    it('faltan 1 hora o menos: 409 COMPRA_NO_CANCELABLE con la hora de salida del origen', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(40 / 60) });
      const compra = await comprar({ codigoVuelo: v.codigo });
      const saldo = await saldoDe();
      const res = await cancelar(compra.id);
      expect(res.status).toBe(409);
      const e = res.body as CuerpoError;
      expect(e.codigo).toBe('COMPRA_NO_CANCELABLE');
      expect(e.mensaje).toMatch(
        /^No puedes cancelar esta compra\. Solo se puede cancelar hasta 1 hora antes de la salida\. El vuelo sale (hoy|el \d{2}\/\d{2}\/\d{4}) a las \d{2}:\d{2}, en menos de 1 hora\.$/,
      );
      expect(await saldoDe()).toBe(saldo);
      await sinCambios(compra.id, 'PAGADA');
    });

    it('un vuelo internacional a 2 h sí se puede cancelar (L2: 1 hora también en internacionales)', async () => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Miami',
        salida: enHoras(2),
      });
      const compra = await comprar({ codigoVuelo: v.codigo });
      expect((await cancelar(compra.id)).status).toBe(200);
    });

    it('vuelo CANCELADO, REALIZADO o con la salida pasada sin marcar: 409 «ya salió o fue cancelado»', async () => {
      const casos = [
        await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO }),
        await crearVuelo(ds, {
          estado: EstadoVuelo.REALIZADO,
          salida: enHoras(-5),
        }),
        await crearVuelo(ds, { salida: enHoras(-2) }),
      ];
      for (const v of casos) {
        const compra = await comprar({ codigoVuelo: v.codigo });
        const saldo = await saldoDe();
        const res = await cancelar(compra.id);
        expect(res.status).toBe(409);
        const e = res.body as CuerpoError;
        expect(e.codigo).toBe('COMPRA_NO_CANCELABLE');
        expect(e.mensaje).toBe(
          'No puedes cancelar esta compra: el vuelo ya salió o fue cancelado.',
        );
        expect(await saldoDe()).toBe(saldo);
        await sinCambios(compra.id, 'PAGADA');
      }
    });

    it('ya cancelada: 409 «La compra R… ya está cancelada.» sin un segundo reintegro', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(72) });
      const compra = await comprar({ codigoVuelo: v.codigo });
      expect((await cancelar(compra.id)).status).toBe(200);
      const antes = await filaDe(compra.id);
      const res = await cancelar(compra.id);
      expect(res.status).toBe(409);
      const e = res.body as CuerpoError;
      expect(e.codigo).toBe('COMPRA_NO_CANCELABLE');
      expect(e.mensaje).toBe(`La compra ${compra.codigo} ya está cancelada.`);
      expect(await reintegros()).toHaveLength(1);
      expect(await saldoDe()).toBe('1000000');
      expect((await filaDe(compra.id)).fecha_cancelacion).toEqual(
        antes.fecha_cancelacion,
      );
    });

    it('RESERVADA, VENCIDA, CANCELADA sin pago, EN_CARRITO, ajena, inexistente o id que no es UUID: 404', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(72) });
      const reservada = await comprar({
        codigoVuelo: v.codigo,
        estado: EstadoReserva.RESERVADA,
      });
      const vencida = await comprar({
        codigoVuelo: v.codigo,
        estado: EstadoReserva.VENCIDA,
      });
      const canceladaSinPago = await comprar({
        codigoVuelo: v.codigo,
        estado: EstadoReserva.CANCELADA,
      });
      const enCarrito = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const otro = await crearCuenta(ds, {
        fechaNacimiento: nacidoHaceAnios(30),
      });
      const tarjetaAjena = await crearTarjeta(ds, otro.id, 1_000_000);
      const ajena = await comprar({
        codigoVuelo: v.codigo,
        cliente: otro.id,
        idTarjeta: tarjetaAjena,
      });
      for (const id of [
        reservada.id,
        vencida.id,
        canceladaSinPago.id,
        enCarrito,
        ajena.id,
        ID_INEXISTENTE,
        'no-es-uuid',
      ]) {
        const res = await cancelar(id);
        expect(res.status).toBe(404);
        const e = res.body as CuerpoError;
        expect(e.codigo).toBe('NO_ENCONTRADO');
        expect(e.mensaje).toBe('No encontramos esa reserva.');
      }
      expect((await filaDe(reservada.id)).estado).toBe('RESERVADA');
      expect((await filaDe(ajena.id)).estado).toBe('PAGADA');
      expect(await saldoDe(tarjetaAjena)).toBe('800000');
      await sinCambios(vencida.id, 'VENCIDA');
    });

    it('401 sin sesión y 403 PROHIBIDO para administrador y root', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(72) });
      const compra = await comprar({ codigoVuelo: v.codigo });
      expect((await cancelar(compra.id, null)).status).toBe(401);
      for (const tipo of [TipoUsuario.ADMINISTRADOR, TipoUsuario.ROOT]) {
        const cuenta = await crearCuenta(ds, {
          tipo,
          datosPersonales: true,
          usuario: tipo === TipoUsuario.ROOT ? 'root' : undefined,
        });
        const res = await cancelar(compra.id, firmarToken(cuenta.id));
        expect(res.status).toBe(403);
        expect((res.body as CuerpoError).codigo).toBe('PROHIBIDO');
      }
      await sinCambios(compra.id, 'PAGADA');
      expect(await saldoDe()).toBe('800000');
    });
  });

  describe('H1.7: correos (modo memoria)', () => {
    it('tres correos, uno por dirección: el del comprador con monto y tarjeta; los de los viajeros sin ellos', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(72) });
      const idsViajero = [
        await crearViajero(ds, {
          nombres: 'Ana',
          apellidos: 'Pérez',
          correo: 'ana@correo.co',
        }),
        await crearViajero(ds, {
          nombres: 'Luis',
          apellidos: 'Gómez',
          correo: 'luis@correo.co',
        }),
      ];
      const compra = await comprar({ codigoVuelo: v.codigo, idsViajero });
      correo.limpiar();
      const res = await cancelar(compra.id);
      expect(res.status).toBe(200);
      await correo.esperarPendientes();

      const enviados = correo.correosEnMemoria();
      expect(enviados.map((c) => c.para).sort()).toEqual([
        'ana@correo.co',
        'camila@correo.co',
        'luis@correo.co',
      ]);
      const ultimos4 = await ultimos4De();
      const delComprador = enviados.find((c) => c.para === 'camila@correo.co');
      expect(delComprador?.asunto).toBe(`Compra ${compra.codigo} cancelada`);
      expect(delComprador?.html).toContain(compra.codigo);
      expect(delComprador?.html).toContain(`Vuelo ${v.codigo}`);
      expect(delComprador?.html).toContain('Ana Pérez, Luis Gómez');
      expect(delComprador?.html).toContain(
        `Reintegramos $200.000 a Débito •••• ${ultimos4}.`,
      );
      for (const c of enviados.filter((x) => x.para !== 'camila@correo.co')) {
        expect(c.html).toContain(compra.codigo);
        expect(c.html).toContain(`Vuelo ${v.codigo}`);
        expect(c.html).toContain('Ana Pérez, Luis Gómez');
        expect(c.html).not.toContain('Reintegramos');
        expect(c.html).not.toContain('200.000');
        expect(c.html).not.toContain(ultimos4);
      }
    });

    it('un viajero con la dirección del comprador no recibe uno aparte, y una dirección repetida sale una vez', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(72) });
      const idsViajero = [
        await crearViajero(ds, { correo: 'CAMILA@correo.co' }),
        await crearViajero(ds, { correo: 'luis@correo.co' }),
        await crearViajero(ds, { correo: 'Luis@correo.co' }),
      ];
      const compra = await comprar({
        codigoVuelo: v.codigo,
        idsViajero,
        precios: [100000, 100000, 100000],
      });
      correo.limpiar();
      expect((await cancelar(compra.id)).status).toBe(200);
      await correo.esperarPendientes();
      const enviados = correo.correosEnMemoria();
      expect(enviados).toHaveLength(2);
      expect(enviados[0].para).toBe('camila@correo.co');
      expect(enviados[0].html).toContain('Reintegramos $300.000');
      expect(enviados[1].para).toBe('luis@correo.co');
    });
  });
});
