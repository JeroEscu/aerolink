import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../src/common/enums/tipo-vuelo.enum';
import { CorreoService } from '../src/correo/correo.service';
import {
  enPlazo,
  pendienteVencidaSql,
  pendienteVigenteSql,
  plazoSolucion,
  plazoSolucionSql,
} from '../src/vuelos/dominio/pendiente-solucion';
import { TareaReembolsoAutomaticoService } from '../src/vuelos/tarea-reembolso-automatico.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearNoticia,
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
const MOTIVO = 'Huelga o paro del personal';

describe('Reembolso automático al vencer el plazo (e2e, HU-12, E7, F4)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tarea: TareaReembolsoAutomaticoService;
  let correo: CorreoService;

  const cliente = async (correoCuenta?: string) =>
    (await crearCuenta(ds, { correo: correoCuenta })).id;
  const saldo = async (idTarjeta: string): Promise<string> => {
    const f: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [idTarjeta],
    );
    return f[0].saldo;
  };
  const contar = async (sql: string, parametros: unknown[] = []) => {
    const f: { n: string }[] = await ds.query(sql, parametros);
    return Number(f[0].n);
  };
  const vueloCancelado = async (
    salida: Date,
    origen = 'Bogotá',
    destino = 'Medellín',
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
      contenido: `${origen} → ${destino}\nSale el 01/01/2027 a las 10:00 · ${origen}, UTC-5\nMotivo: ${MOTIVO}`,
    });
    return v;
  };
  /** Un instante después del plazo nacional del vuelo (salida - 1 h). */
  const despuesDelPlazo = (salida: Date, minutos = 1) =>
    new Date(salida.getTime() - HORA_MS + minutos * 60_000);

  const montar = async (pref = '') => {
    const v = await vueloCancelado(enDias(5));
    const a = await cliente(`${pref}comprador@correo.co`);
    const tarjeta = await crearTarjeta(ds, a, 1_000_000, { tipo: 'DEBITO' });
    const viajeroOtro = await crearViajero(ds, {
      nombres: 'Beto',
      correo: `${pref}beto@correo.co`,
    });
    const viajeroMismo = await crearViajero(ds, {
      nombres: 'Ana',
      correo: `${pref}COMPRADOR@correo.co`,
    });
    const ra = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: a,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjeta,
      idsViajero: [viajeroOtro, viajeroMismo],
      tiquetes: [
        { clase: Clase.ECONOMICA, precioPagado: 157250 },
        { clase: Clase.PRIMERA, precioPagado: 300000 },
      ],
    });
    return { v, a, tarjeta, ra };
  };

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    tarea = app.get(TareaReembolsoAutomaticoService);
    correo = app.get(CorreoService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
  });

  afterEach(() => jest.restoreAllMocks());

  it('F4.1: con el plazo vencido reembolsa todos los tiquetes (automatica = true), un REINTEGRO por tiquete con saldo_posterior y el correo 3 automático', async () => {
    const m = await montar();
    const antes = BigInt(await saldo(m.tarjeta));
    const n = await tarea.reembolsarVencidas(despuesDelPlazo(m.v.salida));
    expect(n).toBe(1);

    const resoluciones: {
      tipo: string;
      automatica: boolean;
      monto: string;
    }[] = await ds.query(
      `SELECT tipo, automatica, trunc(monto_reintegrado)::text AS monto
       FROM resolucion_afectacion ORDER BY monto_reintegrado`,
    );
    expect(resoluciones).toEqual([
      { tipo: 'REINTEGRAR', automatica: true, monto: '157250' },
      { tipo: 'REINTEGRAR', automatica: true, monto: '300000' },
    ]);
    const movs: {
      id_reserva: string;
      monto: string;
      saldo_posterior: string;
    }[] = await ds.query(
      `SELECT id_reserva, trunc(monto)::text AS monto,
                trunc(saldo_posterior)::text AS saldo_posterior
         FROM movimiento_financiero
         WHERE tipo = 'REINTEGRO' AND id_tarjeta = $1 ORDER BY numero`,
      [m.tarjeta],
    );
    expect(movs).toHaveLength(2);
    let corriente = antes;
    for (const x of movs) {
      expect(x.id_reserva).toBe(m.ra.id);
      corriente += BigInt(x.monto);
      expect(x.saldo_posterior).toBe(corriente.toString());
    }
    expect(await saldo(m.tarjeta)).toBe(String(antes + 457250n));
    const suma: { s: string }[] = await ds.query(
      `SELECT trunc(sum(CASE WHEN tipo = 'PAGO' THEN -monto ELSE monto END))::text AS s
       FROM movimiento_financiero WHERE id_tarjeta = $1`,
      [m.tarjeta],
    );
    expect(suma[0].s).toBe(await saldo(m.tarjeta));
    // La reserva sigue PAGADA y no se crea ninguna reserva nueva.
    expect(await contar(`SELECT count(*) AS n FROM reserva`)).toBe(1);

    await correo.esperarPendientes();
    const destinos = correo.correosEnMemoria().map((c) => c.para);
    expect(destinos.sort()).toEqual(
      ['beto@correo.co', 'comprador@correo.co'].sort(),
    );
    const comprador = correo
      .correosEnMemoria()
      .find((c) => c.para === 'comprador@correo.co')!;
    expect(comprador.html).toContain('No se eligió una solución a tiempo');
    expect(comprador.html).toContain('reintegro de $157.250');
    expect(comprador.html).toContain('reintegro de $300.000');
    expect(comprador.html).toContain(MOTIVO);
    expect(comprador.html).toMatch(/•••• \d{4}/);
    const beto = correo
      .correosEnMemoria()
      .find((c) => c.para === 'beto@correo.co')!;
    expect(beto.html).toContain('No se eligió una solución a tiempo');
    expect(beto.html).not.toContain('••••');
  });

  it('F4.1 (W4): una tarjeta vencida recibe el reembolso igual', async () => {
    const m = await montar();
    await ds.query(
      `UPDATE tarjeta_simulada SET fecha_vencimiento = '2020-01-31' WHERE id_tarjeta = $1`,
      [m.tarjeta],
    );
    const antes = BigInt(await saldo(m.tarjeta));
    expect(await tarea.reembolsarVencidas(despuesDelPlazo(m.v.salida))).toBe(1);
    expect(await saldo(m.tarjeta)).toBe(String(antes + 457250n));
  });

  it('F4.2: una reserva derivada pendiente (sin PAGO propio) se reembolsa a la tarjeta del PAGO de la cadena, con el REINTEGRO en la derivada', async () => {
    const antes = await crearVuelo(ds, { salida: enDias(4) });
    const v = await vueloCancelado(enDias(5));
    const c = await cliente();
    const tarjeta = await crearTarjeta(ds, c, 500_000);
    const origen = await crearReserva(ds, {
      codigoVuelo: antes.codigo,
      idCliente: c,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjeta,
      tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
    });
    const derivada = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c,
      estado: EstadoReserva.PAGADA,
      idReservaOrigen: origen.id,
      tiquetes: [{ clase: Clase.ECONOMICA, precioPagado: 120000 }],
    });
    const saldoAntes = BigInt(await saldo(tarjeta));
    expect(await tarea.reembolsarVencidas(despuesDelPlazo(v.salida))).toBe(1);
    const mov: { id_tarjeta: string; id_reserva: string }[] = await ds.query(
      `SELECT id_tarjeta, id_reserva FROM movimiento_financiero WHERE tipo = 'REINTEGRO'`,
    );
    expect(mov).toEqual([{ id_tarjeta: tarjeta, id_reserva: derivada.id }]);
    expect(await saldo(tarjeta)).toBe(String(saldoAntes + 120000n));
  });

  it('F4.3: una segunda corrida, una reserva ya resuelta por el comprador y una con el plazo vigente no hacen nada', async () => {
    const m = await montar();
    const ahora = despuesDelPlazo(m.v.salida);
    expect(await tarea.reembolsarVencidas(ahora)).toBe(1);
    const foto = async () =>
      JSON.stringify(
        await ds.query(
          `SELECT (SELECT count(*) FROM resolucion_afectacion) AS r,
                  (SELECT count(*) FROM movimiento_financiero) AS m,
                  (SELECT sum(saldo) FROM tarjeta_simulada) AS s`,
        ),
      );
    const despuesDePrimera = await foto();
    correo.limpiar();
    expect(await tarea.reembolsarVencidas(ahora)).toBe(0);
    expect(await foto()).toBe(despuesDePrimera);
    await correo.esperarPendientes();
    expect(correo.correosEnMemoria()).toHaveLength(0);

    // Resuelta por el comprador: no se toca.
    const otra = await montar('o');
    await resolverTiquetes(ds, otra.ra.id, {
      tipo: 'REPROGRAMAR',
      codigoVueloNuevo: (await crearVuelo(ds, { salida: enDias(8) })).codigo,
    });
    const resueltas = await foto();
    expect(await tarea.reembolsarVencidas(despuesDelPlazo(otra.v.salida))).toBe(
      0,
    );
    expect(await foto()).toBe(resueltas);

    // Plazo vigente: un milisegundo antes no; en el plazo exacto sí.
    const vigente = await montar('v');
    const plazo = new Date(vigente.v.salida.getTime() - HORA_MS);
    expect(await tarea.reembolsarVencidas(new Date(plazo.getTime() - 1))).toBe(
      0,
    );
    expect(await tarea.reembolsarVencidas(plazo)).toBe(1);
  });

  it('F4.4: un fallo en una reserva (sin tarjeta del pago) no deja nada a medias en ella, se registra sin datos y las demás se reembolsan', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const m = await montar();
    const c = await cliente('sintarjeta@correo.co');
    const sinPago = await crearReserva(ds, {
      codigoVuelo: m.v.codigo,
      idCliente: c,
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    expect(await tarea.reembolsarVencidas(despuesDelPlazo(m.v.salida))).toBe(1);
    expect(
      await contar(
        `SELECT count(*) AS n FROM resolucion_afectacion ra
         JOIN tiquete t ON t.id_tiquete = ra.id_tiquete WHERE t.id_reserva = $1`,
        [sinPago.id],
      ),
    ).toBe(0);
    expect(
      await contar(
        `SELECT count(*) AS n FROM resolucion_afectacion ra
         JOIN tiquete t ON t.id_tiquete = ra.id_tiquete WHERE t.id_reserva = $1`,
        [m.ra.id],
      ),
    ).toBe(2);
    expect(error).toHaveBeenCalledWith(
      'No se pudo reembolsar una reserva vencida.',
    );
    const texto = JSON.stringify(error.mock.calls);
    expect(texto).not.toContain('sintarjeta');
    expect(texto).not.toContain(sinPago.codigo);
  });

  describe('Igualdad entre la versión en memoria y el SQL de pendiente-solucion (plan §4.A)', () => {
    const verPendiente = async (idReserva: string, ahora: Date) => {
      const f: {
        vigente: boolean;
        vencida: boolean;
        plazo: Date;
      }[] = await ds.query(
        `SELECT ${pendienteVigenteSql('r', 'v', '$2::timestamptz')} AS vigente,
                ${pendienteVencidaSql('r', 'v', '$2::timestamptz')} AS vencida,
                ${plazoSolucionSql('v')} AS plazo
         FROM reserva r JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
         WHERE r.id_reserva = $1`,
        [idReserva, ahora],
      );
      return f[0];
    };

    it.each([
      ['NACIONAL', 'Medellín', TipoVuelo.NACIONAL],
      ['INTERNACIONAL', 'Miami', TipoVuelo.INTERNACIONAL],
    ])(
      'vuelo %s: el plazo y los bordes (plazo − 1 ms, exacto, + 1 ms) coinciden con enPlazo',
      async (_n, destino, tipo) => {
        const v = await vueloCancelado(enDias(5), 'Bogotá', destino);
        const c = await cliente();
        const r = await crearReserva(ds, {
          codigoVuelo: v.codigo,
          idCliente: c,
          estado: EstadoReserva.PAGADA,
          idTarjeta: await crearTarjeta(ds, c, 1_000_000),
          tiquetes: [{ clase: Clase.ECONOMICA }],
        });
        const plazo = plazoSolucion(v.salida, tipo);
        for (const ahora of [
          new Date(plazo.getTime() - 1),
          plazo,
          new Date(plazo.getTime() + 1),
        ]) {
          const f = await verPendiente(r.id, ahora);
          expect(new Date(f.plazo).getTime()).toBe(plazo.getTime());
          expect(f.vigente).toBe(enPlazo(plazo, ahora));
          expect(f.vencida).toBe(!enPlazo(plazo, ahora));
        }
      },
    );

    it('solo es pendiente con PAGADA + vuelo CANCELADO + sin resoluciones; una derivada cuenta igual', async () => {
      const v = await vueloCancelado(enDias(5));
      const programado = await crearVuelo(ds, { salida: enDias(6) });
      const c = await cliente();
      const tarjeta = await crearTarjeta(ds, c, 1_000_000);
      const origen = await crearReserva(ds, {
        codigoVuelo: programado.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const derivada = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        idReservaOrigen: origen.id,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const resuelta = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: c,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      await resolverTiquetes(ds, resuelta.id, { tipo: 'REINTEGRAR' });
      const reservada = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: c,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enDias(1),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const antes = new Date(v.salida.getTime() - 2 * HORA_MS);
      const despues = new Date(v.salida.getTime() - HORA_MS + 1);
      const marca = async (id: string, ahora: Date) => {
        const f = await verPendiente(id, ahora);
        return [f.vigente, f.vencida];
      };
      expect(await marca(derivada.id, antes)).toEqual([true, false]);
      expect(await marca(derivada.id, despues)).toEqual([false, true]);
      expect(await marca(origen.id, despues)).toEqual([false, false]); // vuelo PROGRAMADO
      expect(await marca(resuelta.id, despues)).toEqual([false, false]);
      expect(await marca(reservada.id, despues)).toEqual([false, false]);
    });
  });

  it('el HTTP no cambia: la página de una reserva ya reembolsada por la tarea responde «ya tiene solución»', async () => {
    const m = await montar();
    await tarea.reembolsarVencidas(despuesDelPlazo(m.v.salida));
    const r = await request(app.getHttpServer())
      .get(`/api/reservas/${m.ra.id}/solucion`)
      .set('Authorization', `Bearer ${firmarToken(m.a)}`)
      .expect(409);
    expect((r.body as { codigo: string }).codigo).toBe(
      'SOLUCION_NO_DISPONIBLE',
    );
  });
});
