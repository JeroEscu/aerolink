import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CorreoService } from '../src/correo/correo.service';
import {
  Escenario,
  crearEscenario,
  hacerCheckin,
  infraccionesDeSillas,
  sillasOcupadas,
} from './utilidades/check-in-prueba';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

// Generar un PDF dentro de Jest tarda unos segundos (zlib y PNG en el entorno aislado).
jest.setTimeout(120_000);

const LINEA = 'Tu pasabordo quedó anulado.';

/** Viajeros con otros documentos, para una segunda compra en la misma prueba. */
const OTROS = [
  { nombres: 'Sara', apellidos: 'Molina', documento: '1088000101' },
  { nombres: 'Diego', apellidos: 'Ortiz', documento: '1088000102' },
  { nombres: 'Elena', apellidos: 'Vega', documento: '1088000103' },
];

interface FilaCheckin {
  id_tiquete: string;
  estado: string;
  fecha_anulacion: Date | null;
}

/**
 * Anulación del check-in (e2e, HU-23 C7, CK10, CK11, RV17): al cancelar la compra
 * o el vuelo por fuerza mayor, en la misma transacción los `CHECKIN` pasan a
 * ANULADO y las sillas vuelven a DISPONIBLE. `MAIL_MODE=memoria`.
 */
describe('Anulación del check-in (e2e, HU-23 C7)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let tokenAdmin: string;

  const http = () => request(app.getHttpServer());
  const cancelarCompra = (e: Escenario) =>
    http()
      .post(`/api/compras/${e.idReserva}/cancelacion`)
      .set('Authorization', `Bearer ${firmarToken(e.cuenta.id)}`);
  const fuerzaMayor = (e: Escenario) =>
    http()
      .post(`/api/admin/vuelos/${e.codigoVuelo}/fuerza-mayor`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ version: 1, motivo: 'HUELGA' });
  const descargaDelComprador = (e: Escenario, i: number) =>
    http()
      .get(`/api/compras/${e.idReserva}/tiquetes/${e.idsTiquete[i]}/pasabordo`)
      .set('Authorization', `Bearer ${firmarToken(e.cuenta.id)}`);

  const filasCheckin = (): Promise<FilaCheckin[]> =>
    ds.query(
      `SELECT id_tiquete, estado, fecha_anulacion FROM checkin ORDER BY id_tiquete`,
    );
  const sillasDeLosTiquetes = async (e: Escenario): Promise<number> => {
    const f: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM tiquete
       WHERE id_reserva = $1 AND id_silla IS NOT NULL`,
      [e.idReserva],
    );
    return Number(f[0].n);
  };
  const correoDeViajero = async (e: Escenario, i: number): Promise<string> => {
    const f: { correo: string }[] = await ds.query(
      `SELECT vj.correo FROM tiquete t JOIN viajero vj ON vj.id_viajero = t.id_viajero
       WHERE t.id_tiquete = $1`,
      [e.idsTiquete[i]],
    );
    return f[0].correo;
  };
  /** ¿Lleva la línea el correo enviado a cada dirección? `undefined` si no hubo correo. */
  const lineaPorDestino = async (): Promise<Map<string, boolean>> => {
    await correo.esperarPendientes();
    return new Map(
      correo
        .correosEnMemoria()
        .map((c) => [c.para, c.html.includes(LINEA)] as const),
    );
  };
  const saldoDe = async (id: string): Promise<string> => {
    const f: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [id],
    );
    return f[0].saldo;
  };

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

  describe('criterio 1: cancelar la compra', () => {
    it('Camila y Laura confirmadas y Mateo con silla sin confirmar: los dos CHECKIN pasan a ANULADO, las tres sillas quedan DISPONIBLE, los tiquetes sin silla y el reintegro es el de L3', async () => {
      // Mateo (índice 2) tiene la silla 10 asignada, sin confirmar.
      const e = await crearEscenario(ds, {
        conPago: true,
        sillas: [null, null, 10],
      });
      await hacerCheckin(ds, e, [0, 1]);
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(3);

      const r = await cancelarCompra(e).expect(200);
      expect(r.body).toMatchObject({
        compra: { etiqueta: 'CANCELADA' },
        reintegro: { monto: '300000' },
      });

      const filas = await filasCheckin();
      expect(filas).toHaveLength(2);
      for (const f of filas) {
        expect(f.estado).toBe('ANULADO');
        expect(f.fecha_anulacion).not.toBeNull();
      }
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await sillasDeLosTiquetes(e)).toBe(0);
      expect(await infraccionesDeSillas(ds)).toBe(0);
      expect(await saldoDe(e.idTarjeta!)).toBe('1000000');
    });

    it('los correos de L3 llevan «Tu pasabordo quedó anulado.» al comprador y a quien tenía el check-in confirmado, no a quien solo tenía silla', async () => {
      const e = await crearEscenario(ds, {
        conPago: true,
        sillas: [null, null, 10],
      });
      await hacerCheckin(ds, e, [0, 1]);
      await cancelarCompra(e).expect(200);

      const lineas = await lineaPorDestino();
      expect(lineas.get(e.cuenta.correo)).toBe(true);
      expect(lineas.get(await correoDeViajero(e, 0))).toBe(true);
      expect(lineas.get(await correoDeViajero(e, 1))).toBe(true);
      expect(lineas.get(await correoDeViajero(e, 2))).toBe(false);
    });

    it('el pasabordo anulado ya no se descarga: 404', async () => {
      const e = await crearEscenario(ds, { conPago: true });
      await hacerCheckin(ds, e, [0]);
      await descargaDelComprador(e, 0).expect(200);
      await cancelarCompra(e).expect(200);
      await descargaDelComprador(e, 0).expect(404);
    });

    it('sin check-in confirmado, las sillas asignadas también se liberan y los correos no hablan del pasabordo', async () => {
      const e = await crearEscenario(ds, { conPago: true, sillas: [5, 6, 7] });
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(3);

      await cancelarCompra(e).expect(200);

      expect(await filasCheckin()).toHaveLength(0);
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await sillasDeLosTiquetes(e)).toBe(0);
      expect(await infraccionesDeSillas(ds)).toBe(0);
      const lineas = await lineaPorDestino();
      expect(lineas.size).toBeGreaterThan(0);
      expect([...lineas.values()].every((v) => v === false)).toBe(true);
    });

    it('una cancelación rechazada (a menos de 1 hora de la salida) no anula el check-in ni libera las sillas', async () => {
      const e = await crearEscenario(ds, {
        conPago: true,
        horasParaSalir: 0.5,
      });
      await hacerCheckin(ds, e);

      const r = await cancelarCompra(e).expect(409);
      expect((r.body as { codigo: string }).codigo).toBe(
        'COMPRA_NO_CANCELABLE',
      );

      expect((await filasCheckin()).map((f) => f.estado)).toEqual([
        'CONFIRMADO',
        'CONFIRMADO',
        'CONFIRMADO',
      ]);
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(3);
      expect(await sillasDeLosTiquetes(e)).toBe(3);
      expect(await infraccionesDeSillas(ds)).toBe(0);
    });

    it('la compra de otro cliente (en otro vuelo) no se toca', async () => {
      const e = await crearEscenario(ds, { conPago: true });
      await hacerCheckin(ds, e);
      const otra = await crearEscenario(ds, {
        conPago: true,
        viajeros: OTROS,
      });
      await hacerCheckin(ds, otra);

      await cancelarCompra(e).expect(200);

      const f: { id_tiquete: string; estado: string }[] = await ds.query(
        `SELECT id_tiquete, estado FROM checkin WHERE id_tiquete = ANY($1::uuid[])`,
        [otra.idsTiquete],
      );
      expect(f).toHaveLength(3);
      expect(f.every((x) => x.estado === 'CONFIRMADO')).toBe(true);
      expect(await sillasDeLosTiquetes(otra)).toBe(3);
      expect(await infraccionesDeSillas(ds)).toBe(0);
    });
  });

  describe('criterio 2: cancelar el vuelo por fuerza mayor', () => {
    it('con ventana: los CHECKIN pasan a ANULADO y las sillas a DISPONIBLE en la misma transacción; la reserva sigue pendiente de solución', async () => {
      const e = await crearEscenario(ds);
      await hacerCheckin(ds, e);
      const otra = await crearEscenario(ds, {
        viajeros: OTROS,
        sillas: [null, 40, null],
      });
      // La otra compra es de otro vuelo: su check-in no se toca.
      await hacerCheckin(ds, otra, [0]);

      const r = await fuerzaMayor(e).expect(200);
      expect(r.body).toMatchObject({ estado: 'CANCELADO', sinVentana: false });

      const filas: FilaCheckin[] = await ds.query(
        `SELECT id_tiquete, estado, fecha_anulacion FROM checkin
         WHERE id_tiquete = ANY($1::uuid[])`,
        [e.idsTiquete],
      );
      expect(filas).toHaveLength(3);
      for (const f of filas) {
        expect(f.estado).toBe('ANULADO');
        expect(f.fecha_anulacion).not.toBeNull();
      }
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await sillasDeLosTiquetes(e)).toBe(0);
      // El otro vuelo conserva su check-in y sus sillas.
      expect(await sillasOcupadas(ds, otra.codigoVuelo)).toBe(2);
      expect(await sillasDeLosTiquetes(otra)).toBe(2);
      const conservado: { estado: string }[] = await ds.query(
        `SELECT estado FROM checkin WHERE id_tiquete = $1`,
        [otra.idsTiquete[0]],
      );
      expect(conservado[0].estado).toBe('CONFIRMADO');
      expect(await infraccionesDeSillas(ds)).toBe(0);

      const reserva: { estado: string }[] = await ds.query(
        `SELECT estado FROM reserva WHERE id_reserva = $1`,
        [e.idReserva],
      );
      expect(reserva[0].estado).toBe('PAGADA');
    });

    it('con ventana: el aviso al comprador y el informativo a cada viajero llevan la línea del pasabordo anulado', async () => {
      const e = await crearEscenario(ds);
      await hacerCheckin(ds, e, [0, 1]);
      await fuerzaMayor(e).expect(200);

      const lineas = await lineaPorDestino();
      expect(lineas.get(e.cuenta.correo)).toBe(true);
      expect(lineas.get(await correoDeViajero(e, 0))).toBe(true);
      expect(lineas.get(await correoDeViajero(e, 1))).toBe(true);
      // Mateo no tenía check-in confirmado.
      expect(lineas.get(await correoDeViajero(e, 2))).toBe(false);
    });

    it('con ventana y sin check-in, un vuelo con sillas asignadas libera igual y los correos no hablan del pasabordo', async () => {
      const e = await crearEscenario(ds, { sillas: [3, 4, 5] });
      await fuerzaMayor(e).expect(200);

      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await sillasDeLosTiquetes(e)).toBe(0);
      expect(await infraccionesDeSillas(ds)).toBe(0);
      const lineas = await lineaPorDestino();
      expect(lineas.size).toBeGreaterThan(0);
      expect([...lineas.values()].every((v) => v === false)).toBe(true);
    });

    it('sin ventana: anula el check-in, libera las sillas y reembolsa de inmediato; los correos del reembolso llevan la línea', async () => {
      const e = await crearEscenario(ds, {
        conPago: true,
        horasParaSalir: 0.5,
      });
      await hacerCheckin(ds, e, [0, 1]);
      expect(await saldoDe(e.idTarjeta!)).toBe('700000');

      const r = await fuerzaMayor(e).expect(200);
      expect(r.body).toMatchObject({
        sinVentana: true,
        reservasReembolsadas: 1,
        totalReembolsado: '300000',
      });

      expect((await filasCheckin()).map((f) => f.estado)).toEqual([
        'ANULADO',
        'ANULADO',
      ]);
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await sillasDeLosTiquetes(e)).toBe(0);
      expect(await infraccionesDeSillas(ds)).toBe(0);
      expect(await saldoDe(e.idTarjeta!)).toBe('1000000');

      const lineas = await lineaPorDestino();
      expect(lineas.get(e.cuenta.correo)).toBe(true);
      expect(lineas.get(await correoDeViajero(e, 0))).toBe(true);
      expect(lineas.get(await correoDeViajero(e, 2))).toBe(false);
    });

    it('un check-in anulado ya no deja descargar el pasabordo', async () => {
      const e = await crearEscenario(ds);
      await hacerCheckin(ds, e, [0]);
      await descargaDelComprador(e, 0).expect(200);
      await fuerzaMayor(e).expect(200);
      await descargaDelComprador(e, 0).expect(404);
    });
  });
});
