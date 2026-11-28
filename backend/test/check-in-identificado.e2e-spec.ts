import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CorreosCheckinService } from '../src/check-in/correos-check-in';
import { IntentosCheckinService } from '../src/check-in/intentos-check-in.service';
import { CorreoService } from '../src/correo/correo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta, CuentaCreada } from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import {
  CAMILA,
  crearEscenario,
  Escenario,
  hacerCheckin,
  infraccionesDeSillas,
  sillaDeTiquete,
} from './utilidades/check-in-prueba';

// Generar cada PDF dentro de Jest tarda unos segundos (zlib y PNG en el entorno aislado).
jest.setTimeout(180_000);

interface Viajero {
  idTiquete: string;
  nombre: string;
  estado: string;
  silla: string | null;
}

interface Resumen {
  token: string;
  modalidad: string;
  estado: string;
  viajeros: Viajero[];
  autocompletar: {
    idTiquete: string;
    documento: string;
    correo: string;
  } | null;
}

interface Avance {
  token: string;
  viajeros: Viajero[];
}

interface CompraLista {
  id: string;
  codigo: string;
  etiqueta: string;
  checkin: {
    estado: string;
    apertura: { fecha: string; hora: string; zona: string } | null;
    conCheckin: boolean;
    pasabordos: { idTiquete: string; nombre: string; silla: string }[];
  };
}

interface DetalleViajero {
  idTiquete: string;
  nombres: string;
  silla: string | null;
  checkin: 'CONFIRMADO' | 'PENDIENTE' | null;
}

/**
 * Check-in identificado y «Mis viajes» (e2e, HU-23 criterio 8 y K7): desde una
 * compra del cliente, con autocompletado, `CHECKIN` IDENTIFICADO y los campos
 * de check-in de la lista de compras y del detalle.
 */
describe('Check-in identificado (e2e, HU-23)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let correosCheckin: CorreosCheckinService;
  let intentos: IntentosCheckinService;

  const http = () => request(app.getHttpServer());
  const sesion = (c: CuentaCreada) => `Bearer ${firmarToken(c.id)}`;
  const abrir = (e: Escenario, c: CuentaCreada = e.cuenta) =>
    http()
      .get(`/api/compras/${e.idReserva}/check-in`)
      .set('Authorization', sesion(c));
  const iniciar = (
    token: string,
    bloques: unknown,
    c: CuentaCreada | null = null,
  ) => {
    const r = http()
      .post('/api/check-in/iniciar')
      .set('X-Checkin-Token', token);
    return (c ? r.set('Authorization', sesion(c)) : r).send({ bloques });
  };
  const confirmar = (token: string, c: CuentaCreada | null = null) => {
    const r = http()
      .post('/api/check-in/confirmar')
      .set('X-Checkin-Token', token);
    return (c ? r.set('Authorization', sesion(c)) : r).send({});
  };
  const compras = async (c: CuentaCreada): Promise<CompraLista[]> =>
    (
      (
        await http()
          .get('/api/compras')
          .set('Authorization', sesion(c))
          .expect(200)
      ).body as { elementos: CompraLista[] }
    ).elementos;
  const detalle = async (e: Escenario, c: CuentaCreada = e.cuenta) =>
    (
      await http()
        .get(`/api/reservas/${e.idReserva}`)
        .set('Authorization', sesion(c))
        .expect(200)
    ).body as {
      etiqueta: string;
      viajeros: DetalleViajero[];
      cancelacionCompra: { conCheckin: boolean } | null;
    };
  const bloque = (e: Escenario, i: number, documento?: string) => ({
    idTiquete: e.idsTiquete[i],
    documento: documento ?? e.viajeros[i].documento,
    correo: `${e.viajeros[i].nombres.toLowerCase()}@correo.co`,
  });
  const filasCheckin = (): Promise<
    {
      id_tiquete: string;
      id_cliente: string | null;
      modalidad: string;
      estado: string;
    }[]
  > =>
    ds.query(
      `SELECT id_tiquete, id_cliente, modalidad, estado FROM checkin ORDER BY correo_pasabordo`,
    );

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
    correosCheckin = app.get(CorreosCheckinService);
    intentos = app.get(IntentosCheckinService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
    intentos.limpiar();
  });

  describe('abrir la compra (CK5, CK12, RV7, K7)', () => {
    it('trae el resumen con el bloque del cliente para autocompletar (su documento y su correo) y un token IDENTIFICADO', async () => {
      const e = await crearEscenario(ds);
      const r = await abrir(e).expect(200);
      const resumen = r.body as Resumen;
      expect(resumen.modalidad).toBe('IDENTIFICADO');
      expect(resumen.estado).toBe('DISPONIBLE');
      expect(resumen.autocompletar).toEqual({
        idTiquete: e.idsTiquete[0],
        documento: CAMILA.documento,
        correo: e.cuenta.correo,
      });
      expect(resumen.viajeros).toHaveLength(3);
      // Los demás viajeros no traen documento ni correo.
      const texto = JSON.stringify(resumen.viajeros);
      expect(texto).not.toContain('1088000002');
      expect(texto).not.toContain('@');
    });

    it('si el documento de la cuenta no es el de ningún viajero, no autocompleta', async () => {
      const cuenta = await crearCuenta(ds, { dni: '777000111' });
      const e = await crearEscenario(ds, { cuenta });
      const r = await abrir(e).expect(200);
      expect((r.body as Resumen).autocompletar).toBeNull();
    });

    it('K7: una compra ajena, inexistente o un id que no es UUID responden 404', async () => {
      const e = await crearEscenario(ds);
      const otro = await crearCuenta(ds);
      await abrir(e, otro).expect(404);
      await http()
        .get('/api/compras/00000000-0000-4000-8000-000000000000/check-in')
        .set('Authorization', sesion(e.cuenta))
        .expect(404);
      await http()
        .get('/api/compras/no-es-uuid/check-in')
        .set('Authorization', sesion(e.cuenta))
        .expect(404);
    });

    it('una reserva sin pagar del cliente no es una compra: 404', async () => {
      const e = await crearEscenario(ds, {
        estadoReserva: EstadoReserva.RESERVADA,
      });
      await abrir(e).expect(404);
    });

    it('sin sesión es 401 y con un administrador, 403', async () => {
      const e = await crearEscenario(ds);
      await http().get(`/api/compras/${e.idReserva}/check-in`).expect(401);
      const admin = await crearCuenta(ds, { tipo: TipoUsuario.ADMINISTRADOR });
      await abrir(e, admin).expect(403);
    });

    it('una compra cancelada se ve como COMPRA_CANCELADA y no deja iniciar', async () => {
      const e = await crearEscenario(ds);
      await ds.query(
        `UPDATE reserva SET estado = 'CANCELADA', fecha_cancelacion = now() WHERE id_reserva = $1`,
        [e.idReserva],
      );
      const resumen = (await abrir(e).expect(200)).body as Resumen;
      expect(resumen.estado).toBe('COMPRA_CANCELADA');
      await iniciar(resumen.token, [bloque(e, 0)], e.cuenta).expect(409);
    });
  });

  describe('criterio 8: el recorrido identificado', () => {
    it('al confirmar, modalidad IDENTIFICADO e id_cliente del comprador; después la compra queda COMPLETO con un pasabordo por viajero', async () => {
      const e = await crearEscenario(ds);
      const { token } = (await abrir(e).expect(200)).body as Resumen;
      const iniciado = (
        await iniciar(
          token,
          [0, 1, 2].map((i) => bloque(e, i)),
          e.cuenta,
        ).expect(200)
      ).body as Avance;
      expect(iniciado.viajeros.every((v) => v.silla !== null)).toBe(true);
      const confirmado = (await confirmar(iniciado.token, e.cuenta).expect(200))
        .body as Avance;
      expect(confirmado.viajeros.every((v) => v.estado === 'HECHO')).toBe(true);

      const filas = await filasCheckin();
      expect(filas).toHaveLength(3);
      for (const f of filas) {
        expect(f).toMatchObject({
          modalidad: 'IDENTIFICADO',
          id_cliente: e.cuenta.id,
          estado: 'CONFIRMADO',
        });
      }
      await correosCheckin.esperarPendientes();
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(3);

      const [lista] = await compras(e.cuenta);
      expect(lista.checkin.estado).toBe('COMPLETO');
      expect(lista.checkin.conCheckin).toBe(true);
      expect(lista.checkin.pasabordos.map((p) => p.nombre).sort()).toEqual([
        'Camila Restrepo',
        'Laura Gómez Ríos',
        'Mateo Suárez',
      ]);
      expect(lista.checkin.pasabordos.map((p) => p.silla).sort()).toEqual(
        confirmado.viajeros.map((v) => v.silla).sort(),
      );
      expect(await infraccionesDeSillas(ds)).toBe(0);
    });

    it('un token IDENTIFICADO sin la sesión del mismo cliente responde 403 en iniciar, confirmar y descargar', async () => {
      const e = await crearEscenario(ds);
      const otro = await crearCuenta(ds);
      const { token } = (await abrir(e).expect(200)).body as Resumen;
      for (const quien of [null, otro]) {
        await iniciar(token, [bloque(e, 0)], quien).expect(403);
        await confirmar(token, quien).expect(403);
        const d = http()
          .get(`/api/check-in/tiquetes/${e.idsTiquete[0]}/pasabordo`)
          .set('X-Checkin-Token', token);
        await (quien ? d.set('Authorization', sesion(quien)) : d).expect(403);
      }
      const f: { n: string }[] = await ds.query(
        `SELECT count(*)::text AS n FROM silla WHERE estado = 'OCUPADA'`,
      );
      expect(f[0].n).toBe('0');
    });

    it('un administrador con el token IDENTIFICADO tampoco pasa', async () => {
      const e = await crearEscenario(ds);
      const admin = await crearCuenta(ds, { tipo: TipoUsuario.ADMINISTRADOR });
      const { token } = (await abrir(e).expect(200)).body as Resumen;
      await iniciar(token, [bloque(e, 0)], admin).expect(403);
    });

    it('el identificado también valida los datos del bloque (documento que no coincide es 400)', async () => {
      const e = await crearEscenario(ds);
      const { token } = (await abrir(e).expect(200)).body as Resumen;
      const r = await iniciar(
        token,
        [bloque(e, 1, '1088000999')],
        e.cuenta,
      ).expect(400);
      expect(r.body).toMatchObject({ codigo: 'DATOS_NO_COINCIDEN' });
    });

    it('un token del rápido no exige sesión aunque el cliente la tenga, pero la modalidad sigue siendo RAPIDO', async () => {
      const e = await crearEscenario(ds);
      const buscada = (
        await http()
          .post('/api/check-in/rapido')
          .set('Authorization', sesion(e.cuenta))
          .send({ codigoReserva: e.codigoReserva, documento: CAMILA.documento })
          .expect(200)
      ).body as Resumen;
      const iniciado = (
        await iniciar(buscada.token, [bloque(e, 0)], e.cuenta).expect(200)
      ).body as Avance;
      await confirmar(iniciado.token, e.cuenta).expect(200);
      const [fila] = await filasCheckin();
      expect(fila).toMatchObject({ modalidad: 'RAPIDO', id_cliente: null });
    });
  });

  describe('«Mis viajes»: pestaña Compras (plan §6.8)', () => {
    it('muestra los cuatro estados de check-in de las compras del cliente', async () => {
      const cuenta = await crearCuenta(ds, { dni: CAMILA.documento });
      const disponible = await crearEscenario(ds, { cuenta });
      const lejano = await crearEscenario(ds, { cuenta, horasParaSalir: 72 });
      const completo = await crearEscenario(ds, { cuenta });
      await hacerCheckin(ds, completo);
      const cerrado = await crearEscenario(ds, {
        cuenta,
        horasParaSalir: 0.5,
      });
      const cancelado = await crearEscenario(ds, {
        cuenta,
        estadoVuelo: EstadoVuelo.CANCELADO,
      });
      const lista = await compras(cuenta);
      const de = (e: Escenario) =>
        lista.find((c) => c.codigo === e.codigoReserva) as CompraLista;

      expect(de(disponible).checkin).toEqual({
        estado: 'DISPONIBLE',
        apertura: null,
        conCheckin: false,
        pasabordos: [],
      });
      expect(de(lejano).checkin).toMatchObject({
        estado: 'NO_HABILITADO',
        apertura: { zona: 'UTC-5' },
        conCheckin: false,
      });
      expect(de(completo).checkin).toMatchObject({
        estado: 'COMPLETO',
        conCheckin: true,
      });
      expect(de(completo).checkin.pasabordos).toHaveLength(3);
      expect(de(cerrado).checkin.estado).toBe('NO_APLICA');
      expect(de(cancelado).etiqueta).toBe('ELIGE_SOLUCION');
      expect(de(cancelado).checkin.estado).toBe('NO_APLICA');
    });

    it('con el check-in parcial sigue DISPONIBLE y trae solo los pasabordos de quienes ya lo hicieron', async () => {
      const e = await crearEscenario(ds);
      await hacerCheckin(ds, e, [0]);
      const [lista] = await compras(e.cuenta);
      expect(lista.checkin.estado).toBe('DISPONIBLE');
      expect(lista.checkin.conCheckin).toBe(true);
      expect(lista.checkin.pasabordos).toEqual([
        expect.objectContaining({
          idTiquete: e.idsTiquete[0],
          nombre: 'Camila Restrepo',
        }),
      ]);
    });

    it('la fecha de apertura de una compra lejana va en la zona del origen', async () => {
      const e = await crearEscenario(ds, { horasParaSalir: 72 });
      const [lista] = await compras(e.cuenta);
      expect(lista.checkin.apertura).toMatchObject({
        zona: 'UTC-5',
        hora: expect.stringMatching(/^\d{2}:\d{2}$/) as string,
      });
    });
  });

  describe('«Mis viajes»: detalle por viajero (HU23-V14)', () => {
    it('trae el id del tiquete, la silla y el estado del check-in de cada viajero', async () => {
      const e = await crearEscenario(ds);
      const [silla] = await hacerCheckin(ds, e, [0]);
      const d = await detalle(e);
      expect(d.etiqueta).toBe('PAGADA');
      const porId = new Map(d.viajeros.map((v) => [v.idTiquete, v]));
      expect(porId.get(e.idsTiquete[0])).toMatchObject({
        nombres: 'Camila',
        checkin: 'CONFIRMADO',
      });
      expect(porId.get(e.idsTiquete[0])?.silla).toMatch(/^\d{1,2}[A-F]$/);
      expect(porId.get(e.idsTiquete[1])).toMatchObject({
        silla: null,
        checkin: 'PENDIENTE',
      });
      expect((await sillaDeTiquete(ds, e.idsTiquete[0]))?.numero).toBe(silla);
    });

    it('la vista previa de cancelar avisa con conCheckin cuando alguien ya hizo el check-in', async () => {
      const sin = await crearEscenario(ds);
      expect((await detalle(sin)).cancelacionCompra?.conCheckin).toBe(false);
      const con = await crearEscenario(ds, { cuenta: await crearCuenta(ds) });
      await hacerCheckin(ds, con, [1]);
      expect((await detalle(con)).cancelacionCompra?.conCheckin).toBe(true);
    });

    it('en una compra cancelada el check-in del viajero es nulo', async () => {
      const e = await crearEscenario(ds);
      await ds.query(
        `UPDATE reserva SET estado = 'CANCELADA', fecha_cancelacion = now() WHERE id_reserva = $1`,
        [e.idReserva],
      );
      const d = await detalle(e);
      expect(d.viajeros.every((v) => v.checkin === null)).toBe(true);
    });
  });

  describe('descarga del comprador desde «Mis viajes»', () => {
    const pdf = (e: Escenario, i: number, c: CuentaCreada | null) => {
      const r = http().get(
        `/api/compras/${e.idReserva}/tiquetes/${e.idsTiquete[i]}/pasabordo`,
      );
      return c ? r.set('Authorization', sesion(c)) : r;
    };

    it('el comprador descarga el pasabordo de cualquier viajero con check-in confirmado', async () => {
      const e = await crearEscenario(ds);
      await hacerCheckin(ds, e, [0, 1]);
      const r = await pdf(e, 1, e.cuenta)
        .buffer(true)
        .parse((res, cb) => {
          const trozos: Buffer[] = [];
          res.on('data', (t: Buffer) => trozos.push(t));
          res.on('end', () => cb(null, Buffer.concat(trozos)));
        })
        .expect(200);
      expect(r.headers['content-type']).toContain('application/pdf');
      expect(r.headers['content-disposition']).toMatch(
        new RegExp(
          `^attachment; filename="pasabordo-${e.codigoReserva}-\\d{1,2}[A-F]\\.pdf"$`,
        ),
      );
      expect((r.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it('un viajero sin check-in confirmado o un anulado responde 404', async () => {
      const e = await crearEscenario(ds);
      await hacerCheckin(ds, e, [0]);
      await pdf(e, 2, e.cuenta).expect(404);
      await ds.query(
        `UPDATE checkin SET estado = 'ANULADO', fecha_anulacion = now() WHERE id_tiquete = $1`,
        [e.idsTiquete[0]],
      );
      await pdf(e, 0, e.cuenta).expect(404);
    });

    it('K7: otro cliente recibe 404; sin sesión 401; un administrador 403', async () => {
      const e = await crearEscenario(ds);
      await hacerCheckin(ds, e, [0]);
      const otro = await crearCuenta(ds);
      const admin = await crearCuenta(ds, { tipo: TipoUsuario.ADMINISTRADOR });
      await pdf(e, 0, otro).expect(404);
      await pdf(e, 0, null).expect(401);
      await pdf(e, 0, admin).expect(403);
    });
  });
});
