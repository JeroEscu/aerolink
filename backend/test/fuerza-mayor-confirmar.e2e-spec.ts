import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreoService } from '../src/correo/correo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearNoticia,
  crearPromocion,
  crearReserva,
  crearTarjeta,
  crearViajero,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const HORA_MS = 3_600_000;
const enDias = (d: number) => new Date(Date.now() + d * 24 * HORA_MS);
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

interface Resultado {
  codigo: number;
  estado: string;
  version: number;
  motivo: string;
  tituloNoticia: string;
  reprogramados: number;
  reubicados: number;
  reintegrados: number;
  totalReintegrado: string;
  cuposUsados: { codigo: number; ECONOMICA: number; PRIMERA: number }[];
  reservasNuevas: number;
  reservasSinPagarCanceladas: number;
  promocionesDesactivadas: number;
}

type Resolucion = {
  idTiquete: string;
  tipo: 'REPROGRAMAR' | 'REUBICAR' | 'REINTEGRAR';
  codigoVueloNuevo?: number;
};

const MOTIVO = 'Cierre del aeropuerto por tormenta eléctrica';

describe('Cancelación por fuerza mayor: confirmar y correos (e2e, HU-12, T7 y T8)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tokenAdmin: string;
  let correo: CorreoService;

  const http = () => request(app.getHttpServer());
  const confirmar = (
    codigo: number,
    cuerpo: Record<string, unknown>,
    token = tokenAdmin,
  ) =>
    http()
      .post(`/api/admin/vuelos/${codigo}/fuerza-mayor`)
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
  const cuerpoDe = (
    resoluciones: Resolucion[],
    extra: Record<string, unknown> = {},
  ) => ({ version: 1, motivo: MOTIVO, resoluciones, ...extra });
  const codigoError = (r: { body: unknown }) => (r.body as CuerpoError).codigo;
  const errores = (r: { body: unknown }) =>
    (r.body as CuerpoError).errores ?? [];
  const cliente = async (correoCuenta?: string, suscrito = false) =>
    (await crearCuenta(ds, { correo: correoCuenta, suscrito })).id;

  /** Estado de lo que una cancelación escribe, para comprobar que un error no cambia nada. */
  const foto = async (): Promise<string> =>
    JSON.stringify(
      await ds.query(
        `SELECT
           (SELECT count(*) FROM reserva) AS reservas,
           (SELECT count(*) FROM tiquete) AS tiquetes,
           (SELECT count(*) FROM resolucion_afectacion) AS resoluciones,
           (SELECT count(*) FROM movimiento_financiero) AS movimientos,
           (SELECT count(*) FROM noticia) AS noticias,
           (SELECT coalesce(sum(saldo), 0) FROM tarjeta_simulada) AS saldos,
           (SELECT string_agg(codigo_vuelo || estado || version, ',' ORDER BY codigo_vuelo) FROM vuelo) AS vuelos,
           (SELECT count(*) FROM promocion WHERE activa) AS promociones,
           (SELECT string_agg(estado, ',' ORDER BY codigo_reserva) FROM reserva) AS estados`,
      ),
    );
  const saldo = async (idTarjeta: string): Promise<string> => {
    const f: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [idTarjeta],
    );
    return f[0].saldo;
  };
  const llenar = async (codigo: number, clase: Clase, cantidad: number) => {
    const r = await crearReserva(ds, {
      codigoVuelo: codigo,
      idCliente: await cliente(),
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase }],
    });
    if (cantidad > 1) {
      await ds.query(
        `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
         SELECT $1::uuid, t.id_viajero, $2::varchar, 100000, 0
         FROM tiquete t, generate_series(1, $4::int) WHERE t.id_tiquete = $3::uuid`,
        [r.id, clase, r.idsTiquete[0], cantidad - 1],
      );
    }
  };

  /**
   * Vuelo V (Bogotá → Medellín) con promociones y noticia; dos candidatos
   * (N1 misma ruta, N2 Bogotá → Cartagena); la reserva RA de un comprador con
   * tres tiquetes, la RB de otro con uno, una RESERVADA vigente y una vencida.
   */
  const montar = async () => {
    const v = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(5),
    });
    await crearNoticia(ds, { codigoVuelo: v.codigo });
    await crearPromocion(ds, v.codigo, 10);
    await crearPromocion(ds, v.codigo, 20);
    const n1 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(6),
    });
    const n2 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Cartagena',
      salida: enDias(7),
    });
    const a = await cliente('a@correo.co');
    const b = await cliente('b@correo.co');
    const tarjetaA = await crearTarjeta(ds, a, 1_000_000);
    const tarjetaB = await crearTarjeta(ds, b, 1_000_000);
    const ra = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: a,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjetaA,
      tiquetes: [
        { clase: Clase.ECONOMICA, precioPagado: 157250 },
        { clase: Clase.ECONOMICA, precioPagado: 100000 },
        { clase: Clase.PRIMERA, precioPagado: 300000 },
      ],
    });
    const rb = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: b,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjetaB,
      tiquetes: [{ clase: Clase.ECONOMICA, precioPagado: 157250 }],
    });
    const c = await cliente('c@correo.co');
    const rc = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(10),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const d = await cliente('d@correo.co');
    const rd = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: d,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(-3),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    return { v, n1, n2, a, b, c, tarjetaA, tarjetaB, ra, rb, rc, rd };
  };
  type Montaje = Awaited<ReturnType<typeof montar>>;
  const loteCompleto = (m: Montaje): Resolucion[] => [
    {
      idTiquete: m.ra.idsTiquete[0],
      tipo: 'REPROGRAMAR',
      codigoVueloNuevo: m.n1.codigo,
    },
    {
      idTiquete: m.ra.idsTiquete[1],
      tipo: 'REPROGRAMAR',
      codigoVueloNuevo: m.n1.codigo,
    },
    {
      idTiquete: m.ra.idsTiquete[2],
      tipo: 'REUBICAR',
      codigoVueloNuevo: m.n2.codigo,
    },
    { idTiquete: m.rb.idsTiquete[0], tipo: 'REINTEGRAR' },
  ];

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
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    tokenAdmin = firmarToken(admin.id);
  });

  it('B2.1: cancela el vuelo con las tres soluciones, desactiva promociones, cancela las RESERVADA vigentes y publica la noticia', async () => {
    const m = await montar();
    const r = await confirmar(
      m.v.codigo,
      cuerpoDe(loteCompleto(m), { motivo: `   ${MOTIVO}   ` }),
    ).expect(200);
    expect(r.body as Resultado).toEqual({
      codigo: m.v.codigo,
      estado: 'CANCELADO',
      version: 2,
      motivo: MOTIVO,
      tituloNoticia: `Vuelo ${m.v.codigo} cancelado por fuerza mayor`,
      reprogramados: 2,
      reubicados: 1,
      reintegrados: 1,
      totalReintegrado: '157250',
      cuposUsados: [
        { codigo: m.n1.codigo, ECONOMICA: 2, PRIMERA: 0 },
        { codigo: m.n2.codigo, ECONOMICA: 0, PRIMERA: 1 },
      ],
      reservasNuevas: 2,
      reservasSinPagarCanceladas: 1,
      promocionesDesactivadas: 2,
    });
    const vuelo: { estado: string; version: number }[] = await ds.query(
      `SELECT estado, version FROM vuelo WHERE codigo_vuelo = $1`,
      [m.v.codigo],
    );
    expect(vuelo[0]).toEqual({ estado: 'CANCELADO', version: 2 });
    const activas: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM promocion WHERE activa`,
    );
    expect(Number(activas[0].n)).toBe(0);
    const resoluciones: { tipo: string }[] = await ds.query(
      `SELECT tipo FROM resolucion_afectacion ORDER BY tipo`,
    );
    expect(resoluciones.map((x) => x.tipo)).toEqual([
      'REINTEGRAR',
      'REPROGRAMAR',
      'REPROGRAMAR',
      'REUBICAR',
    ]);
    const estados: { codigo_reserva: string; estado: string }[] =
      await ds.query(`SELECT codigo_reserva, estado FROM reserva`);
    const estadoDe = (codigo: string) =>
      estados.find((e) => e.codigo_reserva === codigo)?.estado;
    expect(estadoDe(m.rc.codigo)).toBe('CANCELADA');
    expect(estadoDe(m.rd.codigo)).toBe('RESERVADA'); // la vencida no se toca
    expect(estadoDe(m.ra.codigo)).toBe('PAGADA');
    expect(estadoDe(m.rb.codigo)).toBe('PAGADA');
    const noticia: { titulo: string; contenido: string; tipo: string }[] =
      await ds.query(
        `SELECT tipo, titulo, contenido FROM noticia WHERE codigo_vuelo = $1 AND tipo = 'CANCELACION'`,
        [m.v.codigo],
      );
    expect(noticia).toHaveLength(1);
    expect(noticia[0].titulo).toBe(
      `Vuelo ${m.v.codigo} cancelado por fuerza mayor`,
    );
    expect(noticia[0].contenido).toContain('Bogotá → Medellín');
    expect(noticia[0].contenido).toMatch(
      /Sale el \d{2}\/\d{2}\/\d{4} a las \d{2}:\d{2} · Bogotá, UTC-5/,
    );
    expect(noticia[0].contenido).toContain(`Motivo: ${MOTIVO}`);
  });

  it('B2.2: crea una reserva PAGADA por (reserva de origen, vuelo nuevo), sin PAGO, con los mismos tiquetes y sin silla; la de origen no cambia', async () => {
    const m = await montar();
    const antes: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM movimiento_financiero WHERE tipo = 'PAGO'`,
    );
    await confirmar(m.v.codigo, cuerpoDe(loteCompleto(m))).expect(200);

    const nuevas: {
      id_reserva: string;
      codigo_reserva: string;
      codigo_vuelo: number;
      id_cliente: string;
      estado: string;
      id_reserva_origen: string;
      fecha_vencimiento: Date | null;
    }[] = await ds.query(
      `SELECT * FROM reserva WHERE id_reserva_origen IS NOT NULL ORDER BY codigo_vuelo`,
    );
    expect(nuevas).toHaveLength(2);
    expect(nuevas.map((x) => x.codigo_vuelo)).toEqual([
      m.n1.codigo,
      m.n2.codigo,
    ]);
    for (const n of nuevas) {
      expect(n).toMatchObject({
        id_reserva_origen: m.ra.id,
        id_cliente: m.a,
        estado: 'PAGADA',
        fecha_vencimiento: null,
      });
      expect(n.codigo_reserva).toMatch(/^R\d{6,}$/);
      expect([
        m.ra.codigo,
        m.rb.codigo,
        m.rc.codigo,
        m.rd.codigo,
      ]).not.toContain(n.codigo_reserva);
    }
    expect(nuevas[0].codigo_reserva).not.toBe(nuevas[1].codigo_reserva);

    const tiquetesNuevos: {
      id_reserva: string;
      clase: string;
      precio_pagado: string;
      id_silla: string | null;
      id_viajero: string;
    }[] = await ds.query(
      `SELECT id_reserva, clase, trunc(precio_pagado)::text AS precio_pagado, id_silla, id_viajero
       FROM tiquete WHERE id_reserva = ANY($1::uuid[]) ORDER BY precio_pagado`,
      [nuevas.map((n) => n.id_reserva)],
    );
    expect(tiquetesNuevos.map((t) => [t.clase, t.precio_pagado])).toEqual([
      ['ECONOMICA', '100000'],
      ['ECONOMICA', '157250'],
      ['PRIMERA', '300000'],
    ]);
    expect(tiquetesNuevos.every((t) => t.id_silla === null)).toBe(true);
    const originales: { id_viajero: string }[] = await ds.query(
      `SELECT id_viajero FROM tiquete WHERE id_reserva = $1`,
      [m.ra.id],
    );
    expect(tiquetesNuevos.map((t) => t.id_viajero).sort()).toEqual(
      originales.map((t) => t.id_viajero).sort(),
    );
    // La de origen conserva sus tiquetes y sus resoluciones.
    const deOrigen: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM tiquete t
       JOIN resolucion_afectacion ra ON ra.id_tiquete = t.id_tiquete
       WHERE t.id_reserva = $1`,
      [m.ra.id],
    );
    expect(Number(deOrigen[0].n)).toBe(3);
    // Sin PAGO nuevo.
    const despues: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM movimiento_financiero WHERE tipo = 'PAGO'`,
    );
    expect(despues[0].n).toBe(antes[0].n);

    // Los cupos de los vuelos nuevos bajan en esa clase.
    const cupos: { e: number }[] = await ds.query(
      `SELECT (125 - count(*) FILTER (WHERE t.clase = 'ECONOMICA'))::int AS e
       FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.codigo_vuelo = $1 AND r.estado = 'PAGADA'`,
      [m.n1.codigo],
    );
    expect(cupos[0].e).toBe(123);
  });

  it('B2.3: el reintegro guarda el monto, crea un REINTEGRO en la tarjeta del PAGO y sube el saldo exactamente', async () => {
    const m = await montar();
    // El PAGO sembrado ya descontó el saldo (W2, W6).
    expect(await saldo(m.tarjetaB)).toBe('842750');
    await confirmar(m.v.codigo, cuerpoDe(loteCompleto(m))).expect(200);
    const res: { monto_reintegrado: string }[] = await ds.query(
      `SELECT trunc(monto_reintegrado)::text AS monto_reintegrado
       FROM resolucion_afectacion WHERE id_tiquete = $1`,
      [m.rb.idsTiquete[0]],
    );
    expect(res[0].monto_reintegrado).toBe('157250');
    const mov: {
      id_tarjeta: string;
      id_reserva: string;
      monto: string;
      tipo: string;
    }[] = await ds.query(
      `SELECT id_tarjeta, id_reserva, trunc(monto)::text AS monto, tipo
       FROM movimiento_financiero WHERE tipo = 'REINTEGRO'`,
    );
    expect(mov).toEqual([
      {
        id_tarjeta: m.tarjetaB,
        id_reserva: m.rb.id,
        monto: '157250',
        tipo: 'REINTEGRO',
      },
    ]);
    expect(await saldo(m.tarjetaB)).toBe('1000000');
    expect(await saldo(m.tarjetaA)).toBe('442750'); // la de A no se tocó
  });

  describe('X9 y X16: el modelo definitivo de reservas', () => {
    const movimientos = async (idTarjeta: string) => {
      const f: { monto: string; saldo_posterior: string; tipo: string }[] =
        await ds.query(
          `SELECT tipo, trunc(monto)::text AS monto,
                  trunc(saldo_posterior)::text AS saldo_posterior
           FROM movimiento_financiero WHERE id_tarjeta = $1 ORDER BY numero`,
          [idTarjeta],
        );
      return f;
    };

    it('E4.1: la RESERVADA vigente queda CANCELADA con fecha_cancelacion; la vencida no se toca', async () => {
      const m = await montar();
      await confirmar(m.v.codigo, cuerpoDe(loteCompleto(m))).expect(200);
      const f: {
        id_reserva: string;
        estado: string;
        cancelada_ahora: boolean | null;
      }[] = await ds.query(
        `SELECT id_reserva, estado,
                fecha_cancelacion BETWEEN now() - interval '1 minute' AND now() AS cancelada_ahora
         FROM reserva WHERE id_reserva = ANY($1::uuid[])`,
        [[m.rc.id, m.rd.id]],
      );
      const porId = new Map(f.map((x) => [x.id_reserva, x]));
      expect(porId.get(m.rc.id)).toMatchObject({
        estado: 'CANCELADA',
        cancelada_ahora: true,
      });
      expect(porId.get(m.rd.id)).toMatchObject({
        estado: 'RESERVADA',
        cancelada_ahora: null,
      });
    });

    it('019 (plan §3.2, guardiana de V11): cada reserva que cancela la fuerza mayor tiene fecha_cancelacion igual, al microsegundo, a la fecha_publicacion de la noticia CANCELACION; una cancelación anterior del cliente no', async () => {
      const m = await montar();
      // Otra RESERVADA vigente y una que el cliente canceló antes (otra transacción).
      const otro = await cliente('e@correo.co');
      const re = await crearReserva(ds, {
        codigoVuelo: m.v.codigo,
        idCliente: otro,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const antes = await crearReserva(ds, {
        codigoVuelo: m.v.codigo,
        idCliente: await cliente('f@correo.co'),
        estado: EstadoReserva.CANCELADA,
        fechaCancelacion: enHoras(-1),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      await confirmar(m.v.codigo, cuerpoDe(loteCompleto(m))).expect(200);
      const f: { id_reserva: string; es_igual: boolean }[] = await ds.query(
        `SELECT r.id_reserva, (r.fecha_cancelacion = n.fecha_publicacion) AS es_igual
         FROM reserva r
         JOIN noticia n ON n.codigo_vuelo = r.codigo_vuelo AND n.tipo = 'CANCELACION'
         WHERE r.id_reserva = ANY($1::uuid[])`,
        [[m.rc.id, re.id, antes.id]],
      );
      const porId = new Map(f.map((x) => [x.id_reserva, x.es_igual]));
      expect(porId.get(m.rc.id)).toBe(true);
      expect(porId.get(re.id)).toBe(true);
      expect(porId.get(antes.id)).toBe(false);
    });

    it('E4.2: la reserva nueva copia fecha_pago y cada tiquete nuevo, precio, viajero y porcentaje', async () => {
      const m = await montar();
      await ds.query(
        `UPDATE reserva SET fecha_pago = '2026-01-05T10:00:00Z' WHERE id_reserva = $1`,
        [m.ra.id],
      );
      await ds.query(
        `UPDATE tiquete SET porcentaje_descuento = 15 WHERE id_reserva = $1`,
        [m.ra.id],
      );
      await confirmar(m.v.codigo, cuerpoDe(loteCompleto(m))).expect(200);
      const nuevos: {
        fecha_pago: Date;
        porcentaje_descuento: number;
        precio: string;
        mismo_viajero: boolean;
      }[] = await ds.query(
        `SELECT r.fecha_pago, t.porcentaje_descuento, trunc(t.precio_pagado)::text AS precio,
                EXISTS (SELECT 1 FROM tiquete o WHERE o.id_reserva = $1
                        AND o.id_viajero = t.id_viajero
                        AND o.precio_pagado = t.precio_pagado) AS mismo_viajero
         FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
         WHERE r.id_reserva_origen = $1`,
        [m.ra.id],
      );
      expect(nuevos).toHaveLength(3);
      for (const n of nuevos) {
        expect(new Date(n.fecha_pago).toISOString()).toBe(
          '2026-01-05T10:00:00.000Z',
        );
        expect(n.porcentaje_descuento).toBe(15);
        expect(n.mismo_viajero).toBe(true);
      }
      expect(nuevos.map((n) => n.precio).sort()).toEqual([
        '100000',
        '157250',
        '300000',
      ]);
    });

    it('E4.3 y E5.3: los REINTEGRO de una tarjeta encadenan saldo_posterior en orden y el saldo es la suma de sus movimientos', async () => {
      const m = await montar();
      const antes = BigInt(await saldo(m.tarjetaA));
      const lote: Resolucion[] = [
        { idTiquete: m.ra.idsTiquete[0], tipo: 'REINTEGRAR' },
        { idTiquete: m.ra.idsTiquete[1], tipo: 'REINTEGRAR' },
        { idTiquete: m.ra.idsTiquete[2], tipo: 'REINTEGRAR' },
        { idTiquete: m.rb.idsTiquete[0], tipo: 'REINTEGRAR' },
      ];
      await confirmar(m.v.codigo, cuerpoDe(lote)).expect(200);
      const movs = (await movimientos(m.tarjetaA)).filter(
        (x) => x.tipo === 'REINTEGRO',
      );
      expect(movs).toEqual([
        {
          tipo: 'REINTEGRO',
          monto: '157250',
          saldo_posterior: String(antes + 157250n),
        },
        {
          tipo: 'REINTEGRO',
          monto: '100000',
          saldo_posterior: String(antes + 257250n),
        },
        {
          tipo: 'REINTEGRO',
          monto: '300000',
          saldo_posterior: String(antes + 557250n),
        },
      ]);
      expect(await saldo(m.tarjetaA)).toBe(String(antes + 557250n));
      for (const t of [m.tarjetaA, m.tarjetaB]) {
        const suma: { s: string }[] = await ds.query(
          `SELECT trunc(sum(CASE WHEN tipo = 'PAGO' THEN -monto ELSE monto END))::text AS s
           FROM movimiento_financiero WHERE id_tarjeta = $1`,
          [t],
        );
        expect(suma[0].s).toBe(await saldo(t));
      }
    });

    it('E4.4: una tarjeta vencida recibe el reintegro igual (W4)', async () => {
      const m = await montar();
      await ds.query(
        `UPDATE tarjeta_simulada SET fecha_vencimiento = '2020-01-31' WHERE id_tarjeta = $1`,
        [m.tarjetaB],
      );
      await confirmar(m.v.codigo, cuerpoDe(loteCompleto(m))).expect(200);
      expect(await saldo(m.tarjetaB)).toBe('1000000');
      const movs = await movimientos(m.tarjetaB);
      expect(movs[movs.length - 1]).toEqual({
        tipo: 'REINTEGRO',
        monto: '157250',
        saldo_posterior: '1000000',
      });
    });

    it('E4.7: el lote J4 rechaza el documento activo de otro cliente en el vuelo nuevo', async () => {
      const m = await montar();
      const doc: { tipo_documento: string; documento: string }[] =
        await ds.query(
          `SELECT v.tipo_documento, v.documento FROM tiquete t
           JOIN viajero v ON v.id_viajero = t.id_viajero WHERE t.id_tiquete = $1`,
          [m.ra.idsTiquete[0]],
        );
      const otro = await cliente('otro@correo.co');
      const viajero = await crearViajero(ds, {
        tipoDocumento: doc[0].tipo_documento,
        documento: doc[0].documento,
        idCliente: otro,
      });
      await crearReserva(ds, {
        codigoVuelo: m.n1.codigo,
        idCliente: otro,
        estado: EstadoReserva.PAGADA,
        idsViajero: [viajero],
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const r = await confirmar(m.v.codigo, cuerpoDe(loteCompleto(m))).expect(
        400,
      );
      expect(
        (r.body as { errores: { campo: string; mensaje: string }[] }).errores,
      ).toEqual([
        {
          campo: 'resoluciones[0]',
          mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
        },
      ]);
    });
  });

  it('B2.4 y B2.8: un T′ en una reserva derivada se reintegra a la tarjeta del PAGO de la cadena; el T ya resuelto no vuelve a resolverse', async () => {
    const m = await montar();
    await confirmar(m.v.codigo, cuerpoDe(loteCompleto(m))).expect(200);
    // Ahora se cancela N1, donde A tiene una reserva derivada con dos T′.
    const derivada: { id_reserva: string }[] = await ds.query(
      `SELECT id_reserva FROM reserva WHERE codigo_vuelo = $1 AND id_reserva_origen = $2`,
      [m.n1.codigo, m.ra.id],
    );
    expect(derivada).toHaveLength(1);
    const tiquetes: { id_tiquete: string }[] = await ds.query(
      `SELECT id_tiquete FROM tiquete WHERE id_reserva = $1`,
      [derivada[0].id_reserva],
    );
    expect(tiquetes).toHaveLength(2);
    const antes = await saldo(m.tarjetaA);
    const r = await confirmar(
      m.n1.codigo,
      cuerpoDe(
        tiquetes.map((t) => ({
          idTiquete: t.id_tiquete,
          tipo: 'REINTEGRAR' as const,
        })),
      ),
    ).expect(200);
    expect((r.body as Resultado).totalReintegrado).toBe('257250');
    expect(Number(await saldo(m.tarjetaA)) - Number(antes)).toBe(257250);
    const mov: { id_tarjeta: string; id_reserva: string }[] = await ds.query(
      `SELECT id_tarjeta, id_reserva FROM movimiento_financiero
       WHERE tipo = 'REINTEGRO' AND id_reserva = $1`,
      [derivada[0].id_reserva],
    );
    expect(mov).toHaveLength(2);
    expect(mov.every((x) => x.id_tarjeta === m.tarjetaA)).toBe(true);

    // El T original (en la reserva de origen del vuelo ya cancelado) no se resuelve otra vez.
    const otra = await confirmar(m.v.codigo, {
      version: 2,
      motivo: MOTIVO,
      resoluciones: [{ idTiquete: m.ra.idsTiquete[0], tipo: 'REINTEGRAR' }],
    }).expect(409);
    expect(codigoError(otra)).toBe('VUELO_NO_EDITABLE');
  });

  it('B2.8: un tiquete que ya tiene resolución es «tiquete cerrado»: enviarlo es 409 y no enviarlo se acepta', async () => {
    const m = await montar();
    await ds.query(
      `INSERT INTO resolucion_afectacion (id_tiquete, tipo, monto_reintegrado)
       VALUES ($1, 'REINTEGRAR', 100000)`,
      [m.ra.idsTiquete[1]],
    );
    const todos = loteCompleto(m);
    const r = await confirmar(m.v.codigo, cuerpoDe(todos)).expect(409);
    expect(codigoError(r)).toBe('VUELO_MODIFICADO');
    const sinCerrado = todos.filter((x) => x.idTiquete !== m.ra.idsTiquete[1]);
    await confirmar(m.v.codigo, cuerpoDe(sinCerrado)).expect(200);
  });

  it('HU12-V7: sin tiquetes pagados se confirma con la lista vacía y cancela las reservas sin pagar', async () => {
    const v = await crearVuelo(ds, { salida: enDias(5) });
    await crearNoticia(ds, { codigoVuelo: v.codigo });
    const c = await cliente('c@correo.co');
    await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(10),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const r = await confirmar(v.codigo, cuerpoDe([])).expect(200);
    expect(r.body as Resultado).toMatchObject({
      estado: 'CANCELADO',
      reprogramados: 0,
      reubicados: 0,
      reintegrados: 0,
      totalReintegrado: '0',
      cuposUsados: [],
      reservasNuevas: 0,
      reservasSinPagarCanceladas: 1,
    });
  });

  describe('B2.5: un error no cambia nada ni envía correos', () => {
    const sinCambios = async (
      m: Montaje,
      cuerpo: Record<string, unknown>,
      estado: number,
      codigo: string,
    ) => {
      const antes = await foto();
      const r = await confirmar(m.v.codigo, cuerpo).expect(estado);
      expect(codigoError(r)).toBe(codigo);
      expect(await foto()).toBe(antes);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
      return r;
    };

    it('un vuelo nuevo sin cupo (también por una venta posterior a la carga): 409 CUPO_INSUFICIENTE con el vuelo y la clase', async () => {
      const m = await montar();
      await llenar(m.n1.codigo, Clase.ECONOMICA, 124); // queda 1 libre; el lote pide 2
      const r = await sinCambios(
        m,
        cuerpoDe(loteCompleto(m)),
        409,
        'CUPO_INSUFICIENTE',
      );
      expect(errores(r)).toEqual([
        {
          campo: `vuelo:${m.n1.codigo}:ECONOMICA`,
          mensaje: `El vuelo ${m.n1.codigo} tiene 1 cupo libre en económica y el lote le asigna 2.`,
        },
      ]);
    });

    it('un candidato que no sirve (inexistente, cancelado o con la acción que no corresponde): 400 en la resolución', async () => {
      const m = await montar();
      const cancelado = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(8),
        estado: EstadoVuelo.CANCELADO,
      });
      const [t1, t2, t3] = m.ra.idsTiquete;
      const lote: Resolucion[] = [
        { idTiquete: t1, tipo: 'REPROGRAMAR', codigoVueloNuevo: 999999 },
        {
          idTiquete: t2,
          tipo: 'REPROGRAMAR',
          codigoVueloNuevo: cancelado.codigo,
        },
        { idTiquete: t3, tipo: 'REPROGRAMAR', codigoVueloNuevo: m.n2.codigo },
        { idTiquete: m.rb.idsTiquete[0], tipo: 'REINTEGRAR' },
      ];
      const r = await sinCambios(m, cuerpoDe(lote), 400, 'VALIDACION');
      expect(errores(r).map((e) => e.campo)).toEqual([
        'resoluciones[0]',
        'resoluciones[1]',
        'resoluciones[2]',
      ]);
      expect(errores(r)[2].mensaje).toBe(
        `El vuelo ${m.n2.codigo} no tiene la misma ruta: usa «Reubicar».`,
      );
    });

    it('una reserva con un menor con soluciones distintas: 400 en la reserva', async () => {
      const m = await montar();
      const adulto = await crearViajero(ds);
      const menor = await crearViajero(ds, {
        fechaNacimiento: `${new Date().getUTCFullYear() - 9}-01-01`,
      });
      const cliente2 = await cliente();
      const rm = await crearReserva(ds, {
        codigoVuelo: m.v.codigo,
        idCliente: cliente2,
        estado: EstadoReserva.PAGADA,
        idsViajero: [adulto, menor],
        tiquetes: [{ clase: Clase.PRIMERA }, { clase: Clase.ECONOMICA }],
      });
      const lote: Resolucion[] = [
        ...loteCompleto(m),
        { idTiquete: rm.idsTiquete[0], tipo: 'REINTEGRAR' },
        {
          idTiquete: rm.idsTiquete[1],
          tipo: 'REPROGRAMAR',
          codigoVueloNuevo: m.n1.codigo,
        },
      ];
      const r = await sinCambios(m, cuerpoDe(lote), 400, 'VALIDACION');
      expect(errores(r).map((e) => e.campo)).toEqual([`reserva:${rm.id}`]);
    });

    it('RF-20: el comprador pasaría de 5 tiquetes en el vuelo nuevo: 400', async () => {
      const m = await montar();
      await crearReserva(ds, {
        codigoVuelo: m.n1.codigo,
        idCliente: m.a,
        estado: EstadoReserva.PAGADA,
        tiquetes: Array.from({ length: 4 }, () => ({ clase: Clase.ECONOMICA })),
      });
      const r = await sinCambios(
        m,
        cuerpoDe(loteCompleto(m)),
        400,
        'VALIDACION',
      );
      expect(errores(r).map((e) => e.campo)).toEqual([
        'resoluciones[0]',
        'resoluciones[1]',
      ]);
    });

    it('J4: el mismo documento ya tiene un tiquete activo en el vuelo nuevo: 400', async () => {
      const m = await montar();
      const viajeroRepetido: { id_viajero: string }[] = await ds.query(
        `SELECT id_viajero FROM tiquete WHERE id_tiquete = $1`,
        [m.ra.idsTiquete[0]],
      );
      await crearReserva(ds, {
        codigoVuelo: m.n1.codigo,
        idCliente: m.a,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(4),
        idsViajero: [viajeroRepetido[0].id_viajero],
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const r = await sinCambios(
        m,
        cuerpoDe(loteCompleto(m)),
        400,
        'VALIDACION',
      );
      expect(errores(r)).toEqual([
        {
          campo: 'resoluciones[0]',
          mensaje: 'Este documento ya tiene un tiquete en este vuelo.',
        },
      ]);
    });

    it('un motivo fuera de 10 a 300 caracteres (sin contar los espacios de los extremos): 400 en motivo', async () => {
      const m = await montar();
      for (const motivo of ['corto', '   corto   ', 'x'.repeat(301), '', 123]) {
        const antes = await foto();
        const r = await confirmar(
          m.v.codigo,
          cuerpoDe(loteCompleto(m), { motivo }),
        ).expect(400);
        expect(errores(r).map((e) => e.campo)).toEqual(['motivo']);
        expect(await foto()).toBe(antes);
      }
      // 300 exactos con espacios alrededor sí pasan la validación.
      await confirmar(
        m.v.codigo,
        cuerpoDe(loteCompleto(m), { motivo: ` ${'x'.repeat(300)} ` }),
      ).expect(200);
    });

    it('un tiquete sin resolución o uno que no es del vuelo: 409 VUELO_MODIFICADO', async () => {
      const m = await montar();
      await sinCambios(
        m,
        cuerpoDe(loteCompleto(m).slice(1)),
        409,
        'VUELO_MODIFICADO',
      );
      await sinCambios(
        m,
        cuerpoDe([
          ...loteCompleto(m),
          {
            idTiquete: '11111111-1111-4111-8111-111111111111',
            tipo: 'REINTEGRAR',
          },
        ]),
        409,
        'VUELO_MODIFICADO',
      );
    });

    it('cuerpo mal formado: 400 con los campos', async () => {
      const m = await montar();
      const [t1, t2] = m.ra.idsTiquete;
      const casos: [Record<string, unknown>, string][] = [
        [{ motivo: MOTIVO, resoluciones: [] }, 'version'],
        [{ version: 0, motivo: MOTIVO, resoluciones: [] }, 'version'],
        [{ version: 1, motivo: MOTIVO }, 'resoluciones'],
        [
          cuerpoDe([
            { idTiquete: t1, tipo: 'REINTEGRAR' },
            { idTiquete: t1, tipo: 'REINTEGRAR' },
          ]),
          'resoluciones',
        ],
        [
          cuerpoDe([
            { idTiquete: t1, tipo: 'REINTEGRAR', codigoVueloNuevo: 5 },
          ]),
          'resoluciones.0.codigoVueloNuevo',
        ],
        [
          cuerpoDe([{ idTiquete: t1, tipo: 'REPROGRAMAR' }]),
          'resoluciones.0.codigoVueloNuevo',
        ],
        [
          cuerpoDe([{ idTiquete: t2, tipo: 'ELIMINAR' as 'REINTEGRAR' }]),
          'resoluciones.0.tipo',
        ],
        [
          cuerpoDe([{ idTiquete: 'no-es-uuid', tipo: 'REINTEGRAR' }]),
          'resoluciones.0.idTiquete',
        ],
        [cuerpoDe([], { otro: 1 }), 'otro'],
      ];
      for (const [cuerpo, campo] of casos) {
        const antes = await foto();
        const r = await confirmar(m.v.codigo, cuerpo).expect(400);
        expect(errores(r).map((e) => e.campo)).toContain(campo);
        expect(await foto()).toBe(antes);
      }
    });

    it('más de 250 resoluciones: 400', async () => {
      const m = await montar();
      const lote = Array.from({ length: 251 }, (_, i) => ({
        idTiquete: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        tipo: 'REINTEGRAR' as const,
      }));
      const r = await confirmar(m.v.codigo, cuerpoDe(lote)).expect(400);
      expect(errores(r).map((e) => e.campo)).toContain('resoluciones');
    });
  });

  it('B2.6: otra versión o un conjunto de tiquetes que cambió desde la carga: 409 «El vuelo cambió, recarga.» y nada cambia', async () => {
    const m = await montar();
    const antes = await foto();
    const v = await confirmar(
      m.v.codigo,
      cuerpoDe(loteCompleto(m), { version: 7 }),
    ).expect(409);
    expect(codigoError(v)).toBe('VUELO_MODIFICADO');
    expect((v.body as CuerpoError).mensaje).toBe('El vuelo cambió, recarga.');
    expect(await foto()).toBe(antes);

    // Un tiquete pagado que llegó después de cargar la pantalla.
    await crearReserva(ds, {
      codigoVuelo: m.v.codigo,
      idCliente: await cliente(),
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const despues = await foto();
    const c = await confirmar(m.v.codigo, cuerpoDe(loteCompleto(m))).expect(
      409,
    );
    expect(codigoError(c)).toBe('VUELO_MODIFICADO');
    expect(await foto()).toBe(despues);
  });

  it('rechaza sin ventas (409 VUELO_SIN_VENTAS), vuelo que ya no está PROGRAMADO (409), inexistente (404), visitante (401) y cliente (403)', async () => {
    const sin = await crearVuelo(ds, { salida: enDias(5) });
    const a = await confirmar(sin.codigo, cuerpoDe([])).expect(409);
    expect(codigoError(a)).toBe('VUELO_SIN_VENTAS');
    const pasado = await crearVuelo(ds, { salida: enDias(-1) });
    await crearReserva(ds, {
      codigoVuelo: pasado.codigo,
      idCliente: await cliente(),
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const b = await confirmar(pasado.codigo, cuerpoDe([])).expect(409);
    expect(codigoError(b)).toBe('VUELO_NO_EDITABLE');
    await confirmar(999999, cuerpoDe([])).expect(404);
    await http()
      .post(`/api/admin/vuelos/${sin.codigo}/fuerza-mayor`)
      .send(cuerpoDe([]))
      .expect(401);
    const cli = await crearCuenta(ds);
    await confirmar(sin.codigo, cuerpoDe([]), firmarToken(cli.id)).expect(403);
  });

  it('B2.7: dos lotes que comparten vuelos nuevos en orden distinto no se interbloquean ni exceden la capacidad', async () => {
    const vuelo = (destino: string, dias: number) =>
      crearVuelo(ds, {
        origen: 'Bogotá',
        destino,
        salida: enDias(dias),
      });
    const x1 = await vuelo('Medellín', 5);
    const x2 = await vuelo('Medellín', 5.5);
    const n1 = await vuelo('Medellín', 6);
    const n2 = await vuelo('Cartagena', 7);
    const venta = async (codigo: number) => {
      const idCliente = await cliente();
      return crearReserva(ds, {
        codigoVuelo: codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        idTarjeta: await crearTarjeta(ds, idCliente, 1_000_000),
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
      });
    };
    const r1 = await venta(x1.codigo);
    const r2 = await venta(x2.codigo);
    const [a, b] = await Promise.all([
      confirmar(
        x1.codigo,
        cuerpoDe([
          {
            idTiquete: r1.idsTiquete[0],
            tipo: 'REPROGRAMAR',
            codigoVueloNuevo: n1.codigo,
          },
          {
            idTiquete: r1.idsTiquete[1],
            tipo: 'REUBICAR',
            codigoVueloNuevo: n2.codigo,
          },
        ]),
      ),
      confirmar(
        x2.codigo,
        cuerpoDe([
          {
            idTiquete: r2.idsTiquete[0],
            tipo: 'REUBICAR',
            codigoVueloNuevo: n2.codigo,
          },
          {
            idTiquete: r2.idsTiquete[1],
            tipo: 'REPROGRAMAR',
            codigoVueloNuevo: n1.codigo,
          },
        ]),
      ),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);

    // Con un solo cupo libre, solo uno de los dos lotes cabe.
    const x3 = await vuelo('Medellín', 5.2);
    const x4 = await vuelo('Medellín', 5.3);
    const n3 = await vuelo('Medellín', 8);
    await llenar(n3.codigo, Clase.ECONOMICA, 124);
    const r3 = await venta(x3.codigo);
    const r4 = await venta(x4.codigo);
    const lote = (r: { idsTiquete: string[] }): Resolucion[] => [
      {
        idTiquete: r.idsTiquete[0],
        tipo: 'REPROGRAMAR',
        codigoVueloNuevo: n3.codigo,
      },
      { idTiquete: r.idsTiquete[1], tipo: 'REINTEGRAR' },
    ];
    const [c, d] = await Promise.all([
      confirmar(x3.codigo, cuerpoDe(lote(r3))),
      confirmar(x4.codigo, cuerpoDe(lote(r4))),
    ]);
    expect([c.status, d.status].sort()).toEqual([200, 409]);
    expect(codigoError(c.status === 409 ? c : d)).toBe('CUPO_INSUFICIENTE');
    const ocupados: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.codigo_vuelo = $1 AND r.estado = 'PAGADA' AND t.clase = 'ECONOMICA'`,
      [n3.codigo],
    );
    expect(Number(ocupados[0].n)).toBe(125);
  });

  it('A5.1 (m1): dos cancelaciones cruzadas, con las dos esperando el mismo bloqueo, responden [200, 409 VUELO_MODIFICADO], nunca 500, y la base queda coherente', async () => {
    const x1 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(5),
    });
    const x2 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enDias(5.5),
    });
    expect(x1.codigo).toBeLessThan(x2.codigo);
    const venta = async (codigo: number) => {
      const idCliente = await cliente();
      return crearReserva(ds, {
        codigoVuelo: codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        idTarjeta: await crearTarjeta(ds, idCliente, 1_000_000),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
    };
    const r1 = await venta(x1.codigo);
    const r2 = await venta(x2.codigo);
    const cruzado = (
      r: { idsTiquete: string[] },
      destino: number,
    ): Resolucion[] => [
      {
        idTiquete: r.idsTiquete[0],
        tipo: 'REPROGRAMAR',
        codigoVueloNuevo: destino,
      },
    ];

    // Se retiene el bloqueo del vuelo de menor código hasta que las dos
    // peticiones están esperando; así el cruce no depende de la suerte.
    const retenedor = ds.createQueryRunner();
    await retenedor.connect();
    await retenedor.startTransaction();
    await retenedor.query(
      `SELECT 1 FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE`,
      [x1.codigo],
    );
    let respuestas: request.Response[];
    try {
      const pendientes = Promise.all([
        confirmar(x1.codigo, cuerpoDe(cruzado(r1, x2.codigo))),
        confirmar(x2.codigo, cuerpoDe(cruzado(r2, x1.codigo))),
      ]);
      const limite = Date.now() + 10_000;
      for (;;) {
        const esperando: { n: string }[] = await ds.query(
          `SELECT count(*) AS n FROM pg_stat_activity
           WHERE datname = current_database() AND wait_event_type = 'Lock'
             AND query LIKE '%FOR UPDATE%'`,
        );
        if (Number(esperando[0].n) >= 2 || Date.now() > limite) break;
        await new Promise((r) => setTimeout(r, 25));
      }
      await retenedor.commitTransaction();
      respuestas = await pendientes;
    } finally {
      if (retenedor.isTransactionActive) {
        await retenedor.rollbackTransaction();
      }
      await retenedor.release();
    }
    const estados = respuestas.map((r) => r.status).sort();
    expect(estados).toEqual([200, 409]);
    const perdedora = respuestas.find((r) => r.status === 409)!;
    expect(codigoError(perdedora)).toBe('VUELO_MODIFICADO');

    // Base coherente: un solo vuelo cancelado y un solo tiquete trasladado.
    const cancelados: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM vuelo WHERE estado = $1`,
      [EstadoVuelo.CANCELADO],
    );
    expect(Number(cancelados[0].n)).toBe(1);
    const resoluciones: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM resolucion_afectacion`,
    );
    expect(Number(resoluciones[0].n)).toBe(1);
  });

  describe('B3: correos y noticia', () => {
    /** Comprador con tres viajeros (uno con su mismo correo, en mayúsculas), un suscrito y una reserva sin pagar. */
    const montarCorreos = async () => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(5),
      });
      await crearNoticia(ds, { codigoVuelo: v.codigo });
      await crearPromocion(ds, v.codigo, 10);
      const n1 = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(6),
      });
      const a = await cliente('comprador@correo.co', true);
      const tarjeta = await crearTarjeta(ds, a, 1_000_000);
      const vMisma = await crearViajero(ds, {
        nombres: 'Ana',
        correo: 'COMPRADOR@correo.co',
      });
      const vOtro = await crearViajero(ds, {
        nombres: 'Beto',
        correo: 'beto@correo.co',
      });
      const vReintegro = await crearViajero(ds, {
        nombres: 'Carla',
        correo: 'carla@correo.co',
      });
      const ra = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: a,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        idsViajero: [vMisma, vOtro, vReintegro],
        tiquetes: [
          { clase: Clase.ECONOMICA, precioPagado: 100000 },
          { clase: Clase.PRIMERA, precioPagado: 300000 },
          { clase: Clase.ECONOMICA, precioPagado: 157250 },
        ],
      });
      const b = await cliente('sinpago@correo.co');
      const rb = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: b,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      await cliente('suscrito@correo.co', true);
      await cliente('nosuscrito@correo.co', false);
      const lote: Resolucion[] = [
        {
          idTiquete: ra.idsTiquete[0],
          tipo: 'REPROGRAMAR',
          codigoVueloNuevo: n1.codigo,
        },
        {
          idTiquete: ra.idsTiquete[1],
          tipo: 'REPROGRAMAR',
          codigoVueloNuevo: n1.codigo,
        },
        { idTiquete: ra.idsTiquete[2], tipo: 'REINTEGRAR' },
      ];
      const u: { u: string }[] = await ds.query(
        `SELECT right(numero, 4) AS u FROM tarjeta_simulada WHERE id_tarjeta = $1`,
        [tarjeta],
      );
      return { v, n1, ra, rb, lote, ultimos4: u[0].u };
    };
    const para = (destinatario: string) =>
      correo.correosEnMemoria().filter((c) => c.para === destinatario);

    it('B3.1 a B3.3: comprador (uno por reserva, con todo y la tarjeta), viajeros distintos (sin tarjeta), mismo correo en un solo envío y aviso de la reserva sin pagar, sin exigir suscripción y sin correo de noticia a los suscritos (A4.2, A4.3)', async () => {
      const m = await montarCorreos();
      await confirmar(m.v.codigo, cuerpoDe(m.lote)).expect(200);
      await correo.esperarPendientes();

      const destinatarios = correo.correosEnMemoria().map((c) => c.para);
      expect([...destinatarios].sort()).toEqual(
        [
          'comprador@correo.co',
          'beto@correo.co',
          'carla@correo.co',
          'sinpago@correo.co',
        ].sort(),
      );

      const comprador = para('comprador@correo.co');
      // suscrito y afectado: solo su correo de V12, el viajero con su mismo correo no recibe otro (A4.3)
      expect(comprador).toHaveLength(1);
      expect(comprador[0].html).toContain(MOTIVO);
      expect(comprador[0].html).toContain(m.ra.codigo);
      expect(comprador[0].html).toContain('reprogramado');
      expect(comprador[0].html).toContain(`vuelo ${m.n1.codigo}`);
      expect(comprador[0].html).toMatch(/Código de la reserva nueva: R\d{6,}/);
      expect(comprador[0].html).toContain('reintegro de $157.250');
      expect(comprador[0].html).toContain(`•••• ${m.ultimos4}`);
      expect(comprador[0].html).toContain('Ana Pérez (económica)');
      expect(comprador[0].html).toContain('Beto Pérez (primera clase)');
      expect(comprador[0].html).toContain('Carla Pérez (económica)');
      expect(comprador[0].html).toMatch(/UTC-5/);

      const beto = para('beto@correo.co')[0];
      expect(beto.html).toContain(MOTIVO);
      expect(beto.html).toContain('Beto Pérez (primera clase)');
      expect(beto.html).toMatch(/Código de la reserva nueva: R\d{6,}/);
      expect(beto.html).not.toContain('Ana Pérez (');
      expect(beto.html).not.toContain('••••');

      const carla = para('carla@correo.co')[0];
      expect(carla.html).toContain('reintegro de $157.250');
      expect(carla.html).not.toContain('••••');
      expect(carla.html).not.toContain('tarjeta');

      const sinPago = para('sinpago@correo.co')[0];
      expect(sinPago.html).toContain(m.rb.codigo);
      expect(sinPago.html).toContain(MOTIVO);
      expect(sinPago.html).toContain('Bogotá → Medellín');
      expect(sinPago.html).not.toContain('$');
      expect(sinPago.html).not.toContain('••••');
    });

    it('B3.4: la noticia CANCELACION se publica pero no se envía por correo a los suscritos (A4.1); /api/noticias la muestra primero y oculta la del vuelo y la de su promoción', async () => {
      const m = await montarCorreos();
      await confirmar(m.v.codigo, cuerpoDe(m.lote)).expect(200);
      await correo.esperarPendientes();
      expect(para('suscrito@correo.co')).toHaveLength(0);
      expect(para('nosuscrito@correo.co')).toHaveLength(0);
      expect(
        correo
          .correosEnMemoria()
          .filter(
            (c) =>
              c.asunto.includes('cancelado por fuerza mayor') &&
              c.asunto === `Vuelo ${m.v.codigo} cancelado por fuerza mayor`,
          ),
      ).toHaveLength(0);

      const lista = await http().get('/api/noticias').expect(200);
      const elementos = (
        lista.body as {
          elementos: { tipo: string; titulo: string; codigoVuelo: number }[];
        }
      ).elementos;
      expect(elementos[0]).toMatchObject({
        tipo: 'CANCELACION',
        titulo: `Vuelo ${m.v.codigo} cancelado por fuerza mayor`,
        codigoVuelo: m.v.codigo,
      });
      expect(
        elementos.filter(
          (e) => e.codigoVuelo === m.v.codigo && e.tipo !== 'CANCELACION',
        ),
      ).toEqual([]);
    });

    it('B3.6: si el lote falla no sale ningún correo', async () => {
      const m = await montarCorreos();
      await llenar(m.n1.codigo, Clase.ECONOMICA, 125);
      await confirmar(m.v.codigo, cuerpoDe(m.lote)).expect(409);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('B3.5: un fallo del envío no deshace la cancelación', async () => {
      const m = await montarCorreos();
      jest.spyOn(correo, 'enviar').mockImplementation(() => {
        throw new Error('proveedor caído');
      });
      try {
        await confirmar(m.v.codigo, cuerpoDe(m.lote)).expect(200);
      } finally {
        jest.restoreAllMocks();
      }
      const vuelo: { estado: string }[] = await ds.query(
        `SELECT estado FROM vuelo WHERE codigo_vuelo = $1`,
        [m.v.codigo],
      );
      expect(vuelo[0].estado).toBe('CANCELADO');
    });
  });
});
