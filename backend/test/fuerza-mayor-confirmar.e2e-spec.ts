import { NestExpressApplication } from '@nestjs/platform-express';
import { DateTime } from 'luxon';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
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
  resolverTiquetes,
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
  sinVentana: boolean;
  compradoresAvisados: number;
  reservasPendientes: number;
  reservasReembolsadas: number;
  tiquetesReembolsados: number;
  totalReembolsado: string;
  reservasSinPagarCanceladas: number;
  promocionesDesactivadas: number;
}

const TEXTO_HUELGA = 'Huelga o paro del personal';

describe('Cancelación por fuerza mayor del administrador (e2e, HU-12, E5 a E8)', () => {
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
  const cuerpoDe = (extra: Record<string, unknown> = {}) => ({
    version: 1,
    motivo: 'HUELGA',
    ...extra,
  });
  const codigoError = (r: { body: unknown }) => (r.body as CuerpoError).codigo;
  const errores = (r: { body: unknown }) =>
    (r.body as CuerpoError).errores ?? [];
  const cliente = async (correoCuenta?: string, suscrito = false) =>
    (await crearCuenta(ds, { correo: correoCuenta, suscrito })).id;
  const para = (destinatario: string) =>
    correo.correosEnMemoria().filter((c) => c.para === destinatario);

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
  const contar = async (tabla: string): Promise<number> => {
    const f: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM ${tabla}`,
    );
    return Number(f[0].n);
  };

  /**
   * Vuelo V (Bogotá → Medellín) con promociones y noticia; la reserva RA de un
   * comprador con tres tiquetes, la RB de otro con uno, una RESERVADA vigente y
   * una vencida. `salida` decide si hay ventana (5 días) o no (30 minutos).
   */
  const montar = async (salida: Date = enDias(5), pref = '') => {
    const v = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida,
    });
    await crearNoticia(ds, { codigoVuelo: v.codigo });
    await crearPromocion(ds, v.codigo, 10);
    await crearPromocion(ds, v.codigo, 20);
    const a = await cliente(`${pref}a@correo.co`);
    const b = await cliente(`${pref}b@correo.co`);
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
    const c = await cliente(`${pref}c@correo.co`);
    const rc = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(10),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const d = await cliente(`${pref}d@correo.co`);
    const rd = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: d,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(-3),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    return { v, a, b, c, tarjetaA, tarjetaB, ra, rb, rc, rd };
  };
  const montarSinVentana = () => montar(enHoras(0.5));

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

  describe('con ventana: el comprador elegirá después (E6)', () => {
    it('B2.1 (F2.3): cancela el vuelo, desactiva promociones, cancela las RESERVADA vigentes, publica la noticia y NO guarda resoluciones ni movimientos', async () => {
      const m = await montar();
      const saldoA = await saldo(m.tarjetaA);
      const movimientos = await contar('movimiento_financiero');
      const r = await confirmar(m.v.codigo, cuerpoDe()).expect(200);
      expect(r.body as Resultado).toEqual({
        codigo: m.v.codigo,
        estado: 'CANCELADO',
        version: 2,
        motivo: TEXTO_HUELGA,
        tituloNoticia: `Vuelo ${m.v.codigo} cancelado por fuerza mayor`,
        sinVentana: false,
        compradoresAvisados: 2,
        reservasPendientes: 2,
        reservasReembolsadas: 0,
        tiquetesReembolsados: 0,
        totalReembolsado: '0',
        reservasSinPagarCanceladas: 1,
        promocionesDesactivadas: 2,
      });
      const vuelo: { estado: string; version: number }[] = await ds.query(
        `SELECT estado, version FROM vuelo WHERE codigo_vuelo = $1`,
        [m.v.codigo],
      );
      expect(vuelo[0]).toEqual({ estado: 'CANCELADO', version: 2 });
      expect(await contar('promocion WHERE activa')).toBe(0);
      expect(await contar('resolucion_afectacion')).toBe(0);
      expect(await contar('movimiento_financiero')).toBe(movimientos);
      expect(await saldo(m.tarjetaA)).toBe(saldoA);

      const estados: { codigo_reserva: string; estado: string }[] =
        await ds.query(`SELECT codigo_reserva, estado FROM reserva`);
      const estadoDe = (codigo: string) =>
        estados.find((e) => e.codigo_reserva === codigo)?.estado;
      expect(estadoDe(m.rc.codigo)).toBe('CANCELADA');
      expect(estadoDe(m.rd.codigo)).toBe('RESERVADA'); // la vencida no se toca
      expect(estadoDe(m.ra.codigo)).toBe('PAGADA');
      expect(estadoDe(m.rb.codigo)).toBe('PAGADA');

      const noticia: { titulo: string; contenido: string }[] = await ds.query(
        `SELECT titulo, contenido FROM noticia WHERE codigo_vuelo = $1 AND tipo = 'CANCELACION'`,
        [m.v.codigo],
      );
      expect(noticia).toHaveLength(1);
      expect(noticia[0].contenido).toContain('Bogotá → Medellín');
      expect(noticia[0].contenido).toMatch(
        /Sale el \d{2}\/\d{2}\/\d{4} a las \d{2}:\d{2} · Bogotá, UTC-5/,
      );
      expect(noticia[0].contenido).toContain(`Motivo: ${TEXTO_HUELGA}`);
    });

    it.each([
      ['CONDICIONES_METEOROLOGICAS', 'Condiciones meteorológicas adversas'],
      ['FALLA_TECNICA', 'Falla técnica o mantenimiento no programado'],
      ['CIERRE_AEROPUERTO', 'Cierre del aeropuerto o del espacio aéreo'],
      ['ORDEN_AUTORIDAD', 'Orden de una autoridad aeronáutica'],
      ['EMERGENCIA_SEGURIDAD', 'Emergencia de seguridad'],
      ['DESASTRE_NATURAL', 'Desastre natural'],
    ])('E5: el motivo %s se publica con su texto', async (motivo, texto) => {
      const m = await montar();
      const r = await confirmar(m.v.codigo, cuerpoDe({ motivo })).expect(200);
      expect((r.body as Resultado).motivo).toBe(texto);
      const n: { contenido: string }[] = await ds.query(
        `SELECT contenido FROM noticia WHERE codigo_vuelo = $1 AND tipo = 'CANCELACION'`,
        [m.v.codigo],
      );
      expect(n[0].contenido).toContain(`Motivo: ${texto}`);
    });

    it('E5: «Otro» publica el texto escrito, recortado', async () => {
      const m = await montar();
      const r = await confirmar(
        m.v.codigo,
        cuerpoDe({
          motivo: 'OTRO',
          otroMotivo: '   Cierre por la visita oficial   ',
        }),
      ).expect(200);
      expect((r.body as Resultado).motivo).toBe('Cierre por la visita oficial');
      const n: { contenido: string }[] = await ds.query(
        `SELECT contenido FROM noticia WHERE codigo_vuelo = $1 AND tipo = 'CANCELACION'`,
        [m.v.codigo],
      );
      expect(n[0].contenido).toContain('Motivo: Cierre por la visita oficial');
    });

    it('E4.1: la RESERVADA vigente queda CANCELADA con fecha_cancelacion; la vencida no se toca', async () => {
      const m = await montar();
      await confirmar(m.v.codigo, cuerpoDe()).expect(200);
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
      await confirmar(m.v.codigo, cuerpoDe()).expect(200);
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

    it('HU12-V7 (F2.5): sin tiquetes pagados (solo RESERVADA vigentes) se confirma igual y no queda nada pendiente', async () => {
      const v = await crearVuelo(ds, { salida: enDias(5) });
      await crearNoticia(ds, { codigoVuelo: v.codigo });
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: await cliente('c@correo.co'),
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const r = await confirmar(v.codigo, cuerpoDe()).expect(200);
      expect(r.body as Resultado).toMatchObject({
        estado: 'CANCELADO',
        sinVentana: false,
        compradoresAvisados: 0,
        reservasPendientes: 0,
        reservasReembolsadas: 0,
        totalReembolsado: '0',
        reservasSinPagarCanceladas: 1,
      });
    });

    it('B2.8: una reserva que ya tiene solución no cuenta como pendiente ni recibe aviso', async () => {
      const m = await montar();
      await resolverTiquetes(ds, m.ra.id, { tipo: 'REINTEGRAR' });
      const r = await confirmar(m.v.codigo, cuerpoDe()).expect(200);
      expect(r.body as Resultado).toMatchObject({
        compradoresAvisados: 1,
        reservasPendientes: 1,
      });
      await correo.esperarPendientes();
      expect(para('a@correo.co')).toHaveLength(0);
      expect(para('b@correo.co')).toHaveLength(1);
    });
  });

  describe('sin ventana: reembolso inmediato en la misma transacción (E7)', () => {
    it('F2.4: cada tiquete queda REINTEGRAR automático, con su REINTEGRO y saldo_posterior en la tarjeta del PAGO; el saldo sube exactamente y no queda nada pendiente', async () => {
      const m = await montarSinVentana();
      const saldoA = BigInt(await saldo(m.tarjetaA));
      const saldoB = BigInt(await saldo(m.tarjetaB));
      const r = await confirmar(m.v.codigo, cuerpoDe()).expect(200);
      expect(r.body as Resultado).toMatchObject({
        sinVentana: true,
        compradoresAvisados: 2,
        reservasPendientes: 0,
        reservasReembolsadas: 2,
        tiquetesReembolsados: 4,
        totalReembolsado: '714500',
        reservasSinPagarCanceladas: 1,
      });
      const res: { tipo: string; automatica: boolean; monto: string }[] =
        await ds.query(
          `SELECT tipo, automatica, trunc(monto_reintegrado)::text AS monto
           FROM resolucion_afectacion ORDER BY monto_reintegrado`,
        );
      expect(res).toEqual([
        { tipo: 'REINTEGRAR', automatica: true, monto: '100000' },
        { tipo: 'REINTEGRAR', automatica: true, monto: '157250' },
        { tipo: 'REINTEGRAR', automatica: true, monto: '157250' },
        { tipo: 'REINTEGRAR', automatica: true, monto: '300000' },
      ]);
      expect(BigInt(await saldo(m.tarjetaA))).toBe(saldoA + 557250n);
      expect(BigInt(await saldo(m.tarjetaB))).toBe(saldoB + 157250n);

      // Un REINTEGRO por tiquete, ligado a la reserva del tiquete, con el saldo encadenado.
      const movs: {
        id_reserva: string;
        monto: string;
        saldo_posterior: string;
      }[] = await ds.query(
        `SELECT id_reserva, trunc(monto)::text AS monto,
                trunc(saldo_posterior)::text AS saldo_posterior
         FROM movimiento_financiero
         WHERE tipo = 'REINTEGRO' AND id_tarjeta = $1 ORDER BY numero`,
        [m.tarjetaA],
      );
      expect(movs).toHaveLength(3);
      expect(movs.every((x) => x.id_reserva === m.ra.id)).toBe(true);
      expect(movs.at(-1)!.saldo_posterior).toBe(await saldo(m.tarjetaA));
      let esperado = saldoA;
      for (const x of movs) {
        esperado += BigInt(x.monto);
        expect(x.saldo_posterior).toBe(esperado.toString());
      }
      // La suma de los movimientos de la tarjeta es su saldo.
      const suma: { s: string }[] = await ds.query(
        `SELECT sum(CASE WHEN tipo = 'PAGO' THEN -monto ELSE monto END)::bigint::text AS s
         FROM movimiento_financiero WHERE id_tarjeta = $1`,
        [m.tarjetaA],
      );
      expect(suma[0].s).toBe(await saldo(m.tarjetaA));
      // La reserva sigue PAGADA y queda resuelta: no es pendiente de nadie.
      const resuelta: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM tiquete t
         WHERE t.id_reserva = $1
           AND NOT EXISTS (SELECT 1 FROM resolucion_afectacion ra WHERE ra.id_tiquete = t.id_tiquete)`,
        [m.ra.id],
      );
      expect(Number(resuelta[0].n)).toBe(0);
    });

    it('guardiana ampliada (E7, plan §5.3): la fecha de las resoluciones automáticas y la fecha_cancelacion son la fecha_publicacion de la noticia', async () => {
      const m = await montarSinVentana();
      await confirmar(m.v.codigo, cuerpoDe()).expect(200);
      const f: { n: string }[] = await ds.query(
        `SELECT count(*) AS n
         FROM resolucion_afectacion ra
         JOIN noticia n ON n.codigo_vuelo = $1 AND n.tipo = 'CANCELACION'
         WHERE ra.fecha = n.fecha_publicacion`,
        [m.v.codigo],
      );
      expect(Number(f[0].n)).toBe(4);
      const c: { igual: boolean }[] = await ds.query(
        `SELECT (r.fecha_cancelacion = n.fecha_publicacion) AS igual
         FROM reserva r JOIN noticia n ON n.codigo_vuelo = r.codigo_vuelo AND n.tipo = 'CANCELACION'
         WHERE r.id_reserva = $1`,
        [m.rc.id],
      );
      expect(c[0].igual).toBe(true);
    });

    it('B2.4: un T′ de una reserva derivada se reembolsa a la tarjeta del PAGO de la cadena y su REINTEGRO queda en la reserva derivada', async () => {
      const vOrigen = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(-1),
      });
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enHoras(0.5),
      });
      await crearNoticia(ds, { codigoVuelo: v.codigo });
      const a = await cliente('a@correo.co');
      const tarjeta = await crearTarjeta(ds, a, 1_000_000, {
        tipo: 'DEBITO',
      });
      const origen = await crearReserva(ds, {
        codigoVuelo: vOrigen.codigo,
        idCliente: a,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [{ clase: Clase.ECONOMICA, precioPagado: 80000 }],
      });
      const derivada = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: a,
        estado: EstadoReserva.PAGADA,
        idReservaOrigen: origen.id,
        tiquetes: [{ clase: Clase.ECONOMICA, precioPagado: 80000 }],
      });
      const antes = BigInt(await saldo(tarjeta));
      await confirmar(v.codigo, cuerpoDe()).expect(200);
      expect(BigInt(await saldo(tarjeta))).toBe(antes + 80000n);
      const mov: { id_reserva: string; id_tarjeta: string }[] = await ds.query(
        `SELECT id_reserva, id_tarjeta FROM movimiento_financiero WHERE tipo = 'REINTEGRO'`,
      );
      expect(mov).toEqual([{ id_reserva: derivada.id, id_tarjeta: tarjeta }]);
    });

    it('E4.4: una tarjeta vencida recibe el reembolso igual (W4)', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(0.5) });
      await crearNoticia(ds, { codigoVuelo: v.codigo });
      const a = await cliente('a@correo.co');
      const tarjeta = await crearTarjeta(ds, a, 500_000, {
        fechaVencimiento: '2035-12-31',
      });
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: a,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [{ clase: Clase.ECONOMICA, precioPagado: 100000 }],
      });
      await ds.query(
        `UPDATE tarjeta_simulada SET fecha_vencimiento = '2020-01-31' WHERE id_tarjeta = $1`,
        [tarjeta],
      );
      const antes = BigInt(await saldo(tarjeta));
      await confirmar(v.codigo, cuerpoDe()).expect(200);
      expect(BigInt(await saldo(tarjeta))).toBe(antes + 100000n);
    });

    it('B2.8: un tiquete que ya tiene resolución no se reembolsa otra vez', async () => {
      const m = await montarSinVentana();
      await resolverTiquetes(ds, m.rb.id, { tipo: 'REINTEGRAR' });
      const saldoB = await saldo(m.tarjetaB);
      const resoluciones = await contar('resolucion_afectacion');
      const r = await confirmar(m.v.codigo, cuerpoDe()).expect(200);
      expect(r.body as Resultado).toMatchObject({
        reservasReembolsadas: 1,
        tiquetesReembolsados: 3,
      });
      expect(await saldo(m.tarjetaB)).toBe(saldoB);
      expect(await contar('resolucion_afectacion')).toBe(resoluciones + 3);
    });

    it('un tiquete sin tarjeta del PAGO: 409 CONFLICTO y no cambia nada ni sale ningún correo', async () => {
      const m = await montarSinVentana();
      await ds.query(
        `DELETE FROM movimiento_financiero WHERE id_reserva = $1 AND tipo = 'PAGO'`,
        [m.rb.id],
      );
      const antes = await foto();
      const r = await confirmar(m.v.codigo, cuerpoDe()).expect(409);
      expect(codigoError(r)).toBe('CONFLICTO');
      expect(await foto()).toBe(antes);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });
  });

  describe('B2.5: un error no cambia nada ni envía correos', () => {
    const sinCambios = async (
      m: Awaited<ReturnType<typeof montar>>,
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

    it.each([
      ['un texto libre en lugar del código', { motivo: 'Tormenta en la ruta' }],
      ['el texto de la lista', { motivo: TEXTO_HUELGA }],
      ['sin motivo', { motivo: undefined }],
    ])('F2.2: %s: 400 en motivo', async (_n, extra) => {
      const m = await montar();
      const r = await sinCambios(m, cuerpoDe(extra), 400, 'VALIDACION');
      expect(errores(r).map((e) => e.campo)).toEqual(['motivo']);
    });

    it.each([
      ['9 caracteres', '123456789'],
      ['301 caracteres', 'a'.repeat(301)],
      ['solo espacios', '                    '],
      ['9 con espacios en los extremos', '   123456789   '],
    ])('F2.2: «Otro» con %s: 400 en otroMotivo', async (_n, otroMotivo) => {
      const m = await montar();
      const r = await sinCambios(
        m,
        cuerpoDe({ motivo: 'OTRO', otroMotivo }),
        400,
        'VALIDACION',
      );
      expect(errores(r).map((e) => e.campo)).toEqual(['otroMotivo']);
    });

    it('F2.2: «Otro» sin texto: 400 en otroMotivo', async () => {
      const m = await montar();
      const r = await sinCambios(
        m,
        cuerpoDe({ motivo: 'OTRO' }),
        400,
        'VALIDACION',
      );
      expect(errores(r).map((e) => e.campo)).toEqual(['otroMotivo']);
    });

    it('F2.2: un texto con un motivo de la lista: 400 en otroMotivo', async () => {
      const m = await montar();
      const r = await sinCambios(
        m,
        cuerpoDe({ otroMotivo: 'Un texto que no corresponde' }),
        400,
        'VALIDACION',
      );
      expect(errores(r).map((e) => e.campo)).toEqual(['otroMotivo']);
    });

    it('F2.2: «Otro» con 10 y con 300 caracteres exactos se acepta', async () => {
      const m = await montar();
      await confirmar(
        m.v.codigo,
        cuerpoDe({ motivo: 'OTRO', otroMotivo: '1234567890' }),
      ).expect(200);
      const m2 = await montar(enDias(5), 'otro');
      await confirmar(
        m2.v.codigo,
        cuerpoDe({ motivo: 'OTRO', otroMotivo: 'a'.repeat(300) }),
      ).expect(200);
    });

    it('DAT-5: un campo no declarado, como las resoluciones de la 011, o una versión inválida: 400', async () => {
      const m = await montar();
      const r = await sinCambios(
        m,
        cuerpoDe({ resoluciones: [] }),
        400,
        'VALIDACION',
      );
      expect(errores(r).map((e) => e.campo)).toContain('resoluciones');
      await sinCambios(m, cuerpoDe({ version: 0 }), 400, 'VALIDACION');
      await sinCambios(m, cuerpoDe({ version: '1' }), 400, 'VALIDACION');
    });

    it('B2.6: otra versión: 409 «El vuelo cambió, recarga.»', async () => {
      const m = await montar();
      const r = await sinCambios(
        m,
        cuerpoDe({ version: 7 }),
        409,
        'VUELO_MODIFICADO',
      );
      expect((r.body as CuerpoError).mensaje).toBe('El vuelo cambió, recarga.');
    });

    it('F2.6: sin ventas (409 VUELO_SIN_VENTAS), vuelo que ya no está PROGRAMADO (409), inexistente (404), visitante (401) y cliente o root (403)', async () => {
      const sin = await crearVuelo(ds, { salida: enDias(5) });
      const a = await confirmar(sin.codigo, cuerpoDe()).expect(409);
      expect(codigoError(a)).toBe('VUELO_SIN_VENTAS');
      expect((a.body as CuerpoError).mensaje).toContain('Cancelar vuelo');
      const pasado = await crearVuelo(ds, { salida: enDias(-1) });
      await crearReserva(ds, {
        codigoVuelo: pasado.codigo,
        idCliente: await cliente(),
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const b = await confirmar(pasado.codigo, cuerpoDe()).expect(409);
      expect(codigoError(b)).toBe('VUELO_NO_EDITABLE');
      const cancelado = await crearVuelo(ds, {
        salida: enDias(5),
        estado: EstadoVuelo.CANCELADO,
      });
      const c = await confirmar(cancelado.codigo, cuerpoDe()).expect(409);
      expect(codigoError(c)).toBe('VUELO_NO_EDITABLE');
      await confirmar(999999, cuerpoDe()).expect(404);
      await http()
        .post(`/api/admin/vuelos/${sin.codigo}/fuerza-mayor`)
        .send(cuerpoDe())
        .expect(401);
      const cli = await crearCuenta(ds);
      await confirmar(sin.codigo, cuerpoDe(), firmarToken(cli.id)).expect(403);
      const pendiente = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        estado: EstadoUsuario.PENDIENTE_REGISTRO,
      });
      await confirmar(sin.codigo, cuerpoDe(), firmarToken(pendiente.id)).expect(
        403,
      );
    });

    it('la pantalla del lote ya no existe: GET /fuerza-mayor no se resuelve (E6)', async () => {
      const m = await montar();
      const r = await http()
        .get(`/api/admin/vuelos/${m.v.codigo}/fuerza-mayor`)
        .set('Authorization', `Bearer ${tokenAdmin}`);
      expect(r.status).toBe(404);
    });
  });

  it('F2.1: GET /ventas trae los conteos, las reservas pagadas pendientes y si ya no hay ventana', async () => {
    const m = await montar();
    const ventas = await http()
      .get(`/api/admin/vuelos/${m.v.codigo}/ventas`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .expect(200);
    expect(ventas.body).toEqual({
      tiquetesPagados: 4,
      reservasSinPagar: 1,
      reservasPagadas: 2,
      sinVentana: false,
    });
    await resolverTiquetes(ds, m.rb.id, { tipo: 'REINTEGRAR' });
    const despues = await http()
      .get(`/api/admin/vuelos/${m.v.codigo}/ventas`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .expect(200);
    expect(despues.body).toMatchObject({ reservasPagadas: 1 });

    const s = await montar(enHoras(0.5), 'sin');
    const sin = await http()
      .get(`/api/admin/vuelos/${s.v.codigo}/ventas`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .expect(200);
    expect(sin.body).toMatchObject({ sinVentana: true, reservasPagadas: 2 });
  });

  it('A5.1 (m1): dos administradores cancelan a la vez: [200, 409 VUELO_MODIFICADO], nunca 500, y la base queda coherente', async () => {
    const m = await montar();
    // Se retiene el bloqueo del vuelo hasta que las dos peticiones están
    // esperando; así el cruce no depende de la suerte.
    const retenedor = ds.createQueryRunner();
    await retenedor.connect();
    await retenedor.startTransaction();
    await retenedor.query(
      `SELECT 1 FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE`,
      [m.v.codigo],
    );
    let respuestas: request.Response[];
    try {
      const pendientes = Promise.all([
        confirmar(m.v.codigo, cuerpoDe()),
        confirmar(m.v.codigo, cuerpoDe({ motivo: 'FALLA_TECNICA' })),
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
    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
    const perdedora = respuestas.find((r) => r.status === 409)!;
    expect(codigoError(perdedora)).toBe('VUELO_MODIFICADO');
    expect(await contar(`noticia WHERE tipo = 'CANCELACION'`)).toBe(1);
    expect(await contar(`vuelo WHERE estado = 'CANCELADO'`)).toBe(1);
  });

  describe('B3: correos (E8) y noticia', () => {
    /** Comprador con tres viajeros (uno con su mismo correo, en mayúsculas), un suscrito y una reserva sin pagar. */
    const montarCorreos = async (salida: Date) => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida,
      });
      await crearNoticia(ds, { codigoVuelo: v.codigo });
      await crearPromocion(ds, v.codigo, 10);
      const a = await cliente('comprador@correo.co', true);
      const tarjeta = await crearTarjeta(ds, a, 1_000_000, {
        tipo: 'DEBITO',
      });
      const vMisma = await crearViajero(ds, {
        nombres: 'Ana',
        correo: 'COMPRADOR@correo.co',
      });
      const vOtro = await crearViajero(ds, {
        nombres: 'Beto',
        correo: 'beto@correo.co',
      });
      const vTercero = await crearViajero(ds, {
        nombres: 'Carla',
        correo: 'carla@correo.co',
      });
      const ra = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: a,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        idsViajero: [vMisma, vOtro, vTercero],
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
      const u: { u: string }[] = await ds.query(
        `SELECT right(numero, 4) AS u FROM tarjeta_simulada WHERE id_tarjeta = $1`,
        [tarjeta],
      );
      return { v, ra, rb, ultimos4: u[0].u, salida };
    };

    it('F5.1, F5.2: con ventana, el comprador recibe un aviso con enlace y plazo; cada viajero con otro correo, un informativo sin enlace; el que tiene el correo del comprador, ninguno; sin exigir suscripción', async () => {
      const m = await montarCorreos(enDias(5));
      await confirmar(m.v.codigo, cuerpoDe()).expect(200);
      await correo.esperarPendientes();

      expect(
        correo
          .correosEnMemoria()
          .map((c) => c.para)
          .sort(),
      ).toEqual(
        [
          'comprador@correo.co',
          'beto@correo.co',
          'carla@correo.co',
          'sinpago@correo.co',
        ].sort(),
      );

      const comprador = para('comprador@correo.co');
      expect(comprador).toHaveLength(1);
      expect(comprador[0].asunto).toBe(
        `Tu vuelo ${m.v.codigo} fue cancelado: elige qué hacemos con tu compra ${m.ra.codigo}`,
      );
      expect(comprador[0].html).toContain(`Motivo: ${TEXTO_HUELGA}`);
      expect(comprador[0].html).toContain('Ana Pérez (económica)');
      expect(comprador[0].html).toContain('Beto Pérez (primera clase)');
      expect(comprador[0].html).toContain('Carla Pérez (económica)');
      expect(comprador[0].html).toMatch(/UTC-5/);
      expect(comprador[0].html).toContain(
        `href="http://localhost:4200/mis-viajes/${m.ra.id}/solucion"`,
      );
      const plazo = DateTime.fromJSDate(
        new Date(m.salida.getTime() - HORA_MS),
        {
          zone: 'America/Bogota',
        },
      );
      expect(comprador[0].html).toContain(
        `Tienes hasta el ${plazo.toFormat('dd/MM/yyyy')} a las ${plazo.toFormat('HH:mm')} (hora de Colombia)`,
      );
      expect(comprador[0].html).toContain(
        'Si no eliges antes del plazo, reembolsaremos todo a la tarjeta del pago.',
      );
      expect(comprador[0].html).not.toContain('••••');

      for (const viajero of ['beto@correo.co', 'carla@correo.co']) {
        const informativo = para(viajero)[0];
        expect(informativo.asunto).toBe(`Tu vuelo ${m.v.codigo} fue cancelado`);
        expect(informativo.html).toContain(
          'Quien hizo la compra elegirá la solución; te avisaremos por correo.',
        );
        expect(informativo.html).not.toContain('href=');
        expect(informativo.html).not.toContain('Tienes hasta');
        expect(informativo.html).not.toContain(m.ra.codigo);
      }

      const sinPago = para('sinpago@correo.co')[0];
      expect(sinPago.html).toContain(m.rb.codigo);
      expect(sinPago.html).not.toContain('$');
    });

    it('F5.4 (clarificación 4): sin ventana, el comprador recibe el correo del reembolso (monto y tarjeta) y los viajeros solo el del reembolso, sin el aviso ni el informativo', async () => {
      const m = await montarCorreos(enHoras(0.5));
      await confirmar(m.v.codigo, cuerpoDe()).expect(200);
      await correo.esperarPendientes();

      expect(
        correo
          .correosEnMemoria()
          .map((c) => c.para)
          .sort(),
      ).toEqual(
        [
          'comprador@correo.co',
          'beto@correo.co',
          'carla@correo.co',
          'sinpago@correo.co',
        ].sort(),
      );
      const comprador = para('comprador@correo.co')[0];
      expect(comprador.asunto).toBe(
        `Cancelamos el vuelo ${m.v.codigo} y reembolsamos tu compra ${m.ra.codigo}`,
      );
      expect(comprador.html).toContain(
        `Reembolsamos $557.250 a Débito •••• ${m.ultimos4}. Lamentamos los inconvenientes`,
      );
      expect(comprador.html).not.toContain('href=');
      for (const viajero of ['beto@correo.co', 'carla@correo.co']) {
        const c = para(viajero)[0];
        expect(c.html).toContain(
          'Reembolsamos tu tiquete. Lamentamos los inconvenientes',
        );
        expect(c.html).not.toContain('$');
        expect(c.html).not.toContain('••••');
        expect(c.html).not.toContain('Tienes hasta');
        expect(c.html).not.toContain('href=');
      }
    });

    it('B3.4: la noticia CANCELACION se publica pero no se envía por correo a los suscritos (A4.1); /api/noticias la muestra primero y oculta la del vuelo y la de su promoción', async () => {
      const m = await montarCorreos(enDias(5));
      await confirmar(m.v.codigo, cuerpoDe()).expect(200);
      await correo.esperarPendientes();
      expect(para('suscrito@correo.co')).toHaveLength(0);
      expect(para('nosuscrito@correo.co')).toHaveLength(0);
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

    it('F5.5: si la cancelación falla no sale ningún correo', async () => {
      const m = await montarCorreos(enDias(5));
      await confirmar(m.v.codigo, cuerpoDe({ version: 9 })).expect(409);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('F5.5: un fallo del envío no deshace la cancelación', async () => {
      const m = await montarCorreos(enDias(5));
      jest.spyOn(correo, 'enviar').mockImplementation(() => {
        throw new Error('proveedor caído');
      });
      try {
        await confirmar(m.v.codigo, cuerpoDe()).expect(200);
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
