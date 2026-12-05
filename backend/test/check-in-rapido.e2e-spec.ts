import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreosCheckinService } from '../src/check-in/correos-check-in';
import { IntentosCheckinService } from '../src/check-in/intentos-check-in.service';
import { PasabordoService } from '../src/check-in/pasabordo.service';
import { numeroDeEtiqueta } from '../src/check-in/dominio/cabina';
import { CorreoService } from '../src/correo/correo.service';
import { horaVuelo } from '../src/vuelos/dominio/hora-vuelo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import {
  CAMILA,
  crearEscenario,
  Escenario,
  infraccionesDeSillas,
  LAURA,
  MATEO,
  sillaDeTiquete,
  sillasOcupadas,
} from './utilidades/check-in-prueba';

// Generar cada PDF dentro de Jest tarda unos segundos (zlib y PNG en el entorno aislado).
jest.setTimeout(180_000);

interface Viajero {
  idTiquete: string;
  nombre: string;
  estado: 'ELEGIBLE' | 'HECHO' | 'NO_ELEGIBLE';
  motivo: string | null;
  silla: string | null;
  cambioSillaUsado: boolean;
}

interface Resumen {
  token: string;
  modalidad: string;
  reserva: { id: string; codigo: string; clase: string };
  vuelo: {
    codigo: number;
    origen: string;
    destino: string;
    salida: { hora: string; zona: string };
  };
  estado: string;
  apertura: { fecha: string; hora: string; ciudad: string; zona: string };
  cierre: { fecha: string; hora: string };
  viajeros: Viajero[];
  autocompletar: unknown;
}

interface Avance {
  token: string;
  viajeros: Viajero[];
}

/**
 * Check-in rápido (e2e, HU-23 criterios 1 a 7): buscar la reserva sin sesión,
 * iniciar (verifica y asigna sillas al azar) y confirmar (crea los CHECKIN y
 * manda un correo con el PDF por viajero). `MAIL_MODE=memoria`.
 */
describe('Check-in rápido (e2e, HU-23)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let correosCheckin: CorreosCheckinService;
  let intentos: IntentosCheckinService;

  const http = () => request(app.getHttpServer());
  const buscar = (codigoReserva: string, documento: string) =>
    http().post('/api/check-in/rapido').send({ codigoReserva, documento });
  const iniciar = (token: string | null, bloques: unknown) => {
    const r = http().post('/api/check-in/iniciar');
    return (token ? r.set('X-Checkin-Token', token) : r).send({ bloques });
  };
  const confirmar = (token: string | null) => {
    const r = http().post('/api/check-in/confirmar');
    return (token ? r.set('X-Checkin-Token', token) : r).send({});
  };
  const descargar = (token: string | null, idTiquete: string) => {
    const r = http().get(`/api/check-in/tiquetes/${idTiquete}/pasabordo`);
    return token ? r.set('X-Checkin-Token', token) : r;
  };

  const abrir = async (e: Escenario, documento = e.viajeros[1].documento) => {
    const r = await buscar(e.codigoReserva, documento).expect(200);
    return r.body as Resumen;
  };
  const bloqueDe = (e: Escenario, i: number, documento?: string) => ({
    idTiquete: e.idsTiquete[i],
    documento: documento ?? e.viajeros[i].documento,
    correo: `${e.viajeros[i].nombres.toLowerCase()}@correo.co`,
  });
  const iniciarAlgunos = async (e: Escenario, indices: number[]) => {
    const { token } = await abrir(e);
    const r = await iniciar(
      token,
      indices.map((i) => bloqueDe(e, i)),
    ).expect(200);
    return r.body as Avance;
  };
  const esperarCorreos = async () => {
    await correosCheckin.esperarPendientes();
    await correo.esperarPendientes();
  };
  const filasCheckin = (): Promise<
    {
      id_tiquete: string;
      id_cliente: string | null;
      modalidad: string;
      estado: string;
      codigo_qr: string;
      correo_pasabordo: string;
    }[]
  > =>
    ds.query(
      `SELECT id_tiquete, id_cliente, modalidad, estado, codigo_qr, correo_pasabordo
       FROM checkin ORDER BY correo_pasabordo`,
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
    jest.restoreAllMocks();
  });

  describe('criterio 1: buscar la reserva', () => {
    it('un visitante ve el resumen y los viajeros solo por nombre, ninguno marcado, sin documentos ni correos', async () => {
      const e = await crearEscenario(ds);
      const r = await buscar(
        ` ${e.codigoReserva.toLowerCase()} `,
        ' 1088000002 ',
      ).expect(200);
      const resumen = r.body as Resumen;
      expect(resumen).toMatchObject({
        modalidad: 'RAPIDO',
        estado: 'DISPONIBLE',
        reserva: {
          id: e.idReserva,
          codigo: e.codigoReserva,
          clase: 'ECONOMICA',
        },
        vuelo: {
          codigo: e.codigoVuelo,
          origen: 'Pereira',
          destino: 'Bogotá',
          salida: { zona: 'UTC-5' },
        },
        autocompletar: null,
      });
      expect(
        resumen.viajeros.map((v) => [v.nombre, v.estado, v.silla]),
      ).toEqual([
        ['Camila Restrepo', 'ELEGIBLE', null],
        ['Laura Gómez Ríos', 'ELEGIBLE', null],
        ['Mateo Suárez', 'ELEGIBLE', null],
      ]);
      const texto = JSON.stringify(r.body);
      for (const v of [CAMILA, LAURA, MATEO]) {
        expect(texto).not.toContain(v.documento);
      }
      expect(texto).not.toContain('correo');
      expect(typeof resumen.token).toBe('string');
    });

    it('con sesión se comporta igual: no autocompleta y el token es RAPIDO', async () => {
      const e = await crearEscenario(ds);
      const r = await buscar(e.codigoReserva, CAMILA.documento)
        .set('Authorization', `Bearer ${firmarToken(e.cuenta.id)}`)
        .expect(200);
      expect((r.body as Resumen).modalidad).toBe('RAPIDO');
      expect((r.body as Resumen).autocompletar).toBeNull();
    });

    it('la vigencia de la ventana va en la zona del origen con su zona visible', async () => {
      const e = await crearEscenario(ds);
      const r = (await abrir(e)).apertura;
      expect(r).toMatchObject({ ciudad: 'Pereira', zona: 'UTC-5' });
      const esperado = horaVuelo(
        new Date(e.salida.getTime() - 24 * 3_600_000),
        'America/Bogota',
        'Pereira',
      );
      expect(r.hora).toBe(esperado.hora);
    });
  });

  describe('criterio 2: errores al buscar', () => {
    it('un código inexistente y un documento ajeno dan el mismo error', async () => {
      const e = await crearEscenario(ds);
      for (const [codigo, documento] of [
        ['R999999', CAMILA.documento],
        [e.codigoReserva, '9999999999'],
      ]) {
        const r = await buscar(codigo, documento).expect(404);
        expect(r.body).toMatchObject({
          estadoHttp: 404,
          codigo: 'RESERVA_NO_COINCIDE',
          mensaje: 'El código o el documento no coinciden con una reserva',
        } satisfies Partial<CuerpoError>);
      }
    });

    it('una reserva RESERVADA o VENCIDA o cancelada sin pagar no se puede usar', async () => {
      const reservada = await crearEscenario(ds, {
        estadoReserva: EstadoReserva.RESERVADA,
      });
      const r = await buscar(reservada.codigoReserva, CAMILA.documento).expect(
        409,
      );
      expect(r.body).toMatchObject({
        codigo: 'RESERVA_SIN_PAGAR',
        mensaje: 'Esta reserva aún no está pagada',
      });
      const vencida = await crearEscenario(ds, {
        estadoReserva: EstadoReserva.VENCIDA,
        cuenta: await crearCuenta(ds),
      });
      await buscar(vencida.codigoReserva, CAMILA.documento).expect(409);
      const cancelada = await crearEscenario(ds, {
        estadoReserva: EstadoReserva.CANCELADA,
        cuenta: await crearCuenta(ds),
      });
      const c = await buscar(cancelada.codigoReserva, CAMILA.documento);
      // Una CANCELADA que nunca se pagó: la fábrica no pone `fecha_pago`.
      expect(c.status).toBe(409);
      expect(c.body).toMatchObject({
        codigo: 'RESERVA_SIN_PAGAR',
        mensaje: 'Esta reserva fue cancelada',
      });
    });

    it('un código o documento con formato inválido es 400 de validación', async () => {
      for (const cuerpo of [
        {},
        { codigoReserva: '', documento: '1088000001' },
        { codigoReserva: 'ABC', documento: '1088000001' },
        { codigoReserva: 'R000123', documento: '' },
        { codigoReserva: 'R000123', documento: '12' },
        { codigoReserva: 'R000123', documento: '1088000001', otro: 1 },
      ]) {
        const r = await http().post('/api/check-in/rapido').send(cuerpo);
        expect(r.status).toBe(400);
        expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
      }
    });
  });

  describe('criterio 3: ventana y cancelaciones', () => {
    it('faltando más de 24 h: NO_HABILITADO con la apertura, y la API rechaza iniciar', async () => {
      const e = await crearEscenario(ds, { horasParaSalir: 72 });
      const resumen = await abrir(e);
      expect(resumen.estado).toBe('NO_HABILITADO');
      expect(resumen.viajeros.every((v) => v.estado === 'NO_ELEGIBLE')).toBe(
        true,
      );
      expect(resumen.viajeros[0].motivo).toMatch(
        /^El check-in de este vuelo abre el \d{2}\/\d{2}\/\d{4} a las \d{2}:\d{2}, hora de Pereira \(UTC-5\)\.$/,
      );
      const r = await iniciar(resumen.token, [bloqueDe(e, 0)]).expect(409);
      expect(r.body).toMatchObject({ codigo: 'CHECKIN_NO_DISPONIBLE' });
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
    });

    it('con la ventana cerrada: CERRADO con la hora de cierre, y la API rechaza iniciar', async () => {
      const e = await crearEscenario(ds, { horasParaSalir: 0.6 });
      const resumen = await abrir(e);
      expect(resumen.estado).toBe('CERRADO');
      expect(resumen.viajeros[0].motivo).toMatch(
        /^El check-in de este vuelo cerró el \d{2}\/\d{2}\/\d{4} a las \d{2}:\d{2}, hora de Pereira \(UTC-5\)\.$/,
      );
      await iniciar(resumen.token, [bloqueDe(e, 0)]).expect(409);
    });

    it('una compra cancelada: COMPRA_CANCELADA, y la API rechaza iniciar', async () => {
      const e = await crearEscenario(ds);
      await ds.query(
        `UPDATE reserva SET estado = 'CANCELADA', fecha_cancelacion = now() WHERE id_reserva = $1`,
        [e.idReserva],
      );
      const resumen = await abrir(e);
      expect(resumen.estado).toBe('COMPRA_CANCELADA');
      expect(resumen.viajeros[0].motivo).toBe('Esta compra fue cancelada.');
      await iniciar(resumen.token, [bloqueDe(e, 0)]).expect(409);
    });

    it('un vuelo cancelado: VUELO_CANCELADO (E11), y la API rechaza iniciar', async () => {
      const e = await crearEscenario(ds, {
        estadoVuelo: EstadoVuelo.CANCELADO,
      });
      const resumen = await abrir(e);
      expect(resumen.estado).toBe('VUELO_CANCELADO');
      expect(resumen.viajeros[0].motivo).toBe('Este vuelo fue cancelado.');
      await iniciar(resumen.token, [bloqueDe(e, 0)]).expect(409);
    });

    it('un vuelo internacional cierra 3 h antes de la salida', async () => {
      const e = await crearEscenario(ds, {
        origen: 'Bogotá',
        destino: 'Madrid',
        horasParaSalir: 2.5,
      });
      expect(e.tipoVuelo).toBe('INTERNACIONAL');
      expect((await abrir(e)).estado).toBe('CERRADO');
    });
  });

  describe('criterio 4: iniciar', () => {
    it('asigna al azar una silla DISPONIBLE de económica a cada marcado, OCUPADA y en su tiquete; Mateo sigue sin silla', async () => {
      const e = await crearEscenario(ds);
      const avance = await iniciarAlgunos(e, [0, 1]);
      expect(avance.viajeros.map((v) => [v.nombre, v.silla !== null])).toEqual([
        ['Camila Restrepo', true],
        ['Laura Gómez Ríos', true],
        ['Mateo Suárez', false],
      ]);
      const sillas: number[] = [];
      for (const i of [0, 1]) {
        const s = await sillaDeTiquete(ds, e.idsTiquete[i]);
        expect(s?.estado).toBe('OCUPADA');
        // Económica nacional: de la 26 a la 150 (la primera clase llega hasta la 25).
        expect(s?.numero).toBeGreaterThan(25);
        sillas.push(s?.numero as number);
        expect(avance.viajeros[i].silla).toMatch(/^\d{1,2}[A-F]$/);
        expect(
          numeroDeEtiqueta(e.tipoVuelo, avance.viajeros[i].silla as string),
        ).toBe(s?.numero);
      }
      expect(new Set(sillas).size).toBe(2);
      expect(await sillaDeTiquete(ds, e.idsTiquete[2])).toBeNull();
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(2);
      expect(await infraccionesDeSillas(ds)).toBe(0);
      expect(await filasCheckin()).toHaveLength(0);
    });

    it('en primera clase asigna una silla de primera', async () => {
      const e = await crearEscenario(ds, { clase: Clase.PRIMERA });
      await iniciarAlgunos(e, [0]);
      expect(
        (await sillaDeTiquete(ds, e.idsTiquete[0]))?.numero,
      ).toBeLessThanOrEqual(25);
    });

    it('si se sale y se vuelve a iniciar, se ven las mismas sillas (no se asignan otras)', async () => {
      const e = await crearEscenario(ds);
      const primera = await iniciarAlgunos(e, [0, 1]);
      const segunda = await iniciarAlgunos(e, [0, 1]);
      expect(segunda.viajeros.map((v) => v.silla)).toEqual(
        primera.viajeros.map((v) => v.silla),
      );
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(2);
    });

    it('volver a iniciar con el token que devolvió el cambio de silla conserva las sillas y no gasta el cambio otra vez', async () => {
      const e = await crearEscenario(ds);
      const primera = await iniciarAlgunos(e, [0, 1]);
      const cambiar = (token: string, i: number, silla: string) =>
        http()
          .put(`/api/check-in/tiquetes/${e.idsTiquete[i]}/silla`)
          .set('X-Checkin-Token', token)
          .send({ silla });
      // Una silla de económica que ninguno de los dos tiene.
      const destino = ['18D', '19F'].find(
        (s) => !primera.viajeros.some((v) => v.silla === s),
      ) as string;

      const cambio = await cambiar(primera.token, 0, destino).expect(200);
      const tokenDelCambio = (cambio.body as { token: string }).token;
      const sillas = (
        await Promise.all(
          [0, 1].map((i) => sillaDeTiquete(ds, e.idsTiquete[i])),
        )
      ).map((s) => s?.numero);

      // Lo que hace la pantalla al volver al paso 1 y reiniciar.
      const segunda = await iniciar(
        tokenDelCambio,
        [0, 1].map((i) => bloqueDe(e, i)),
      ).expect(200);
      const viajeros = (segunda.body as Avance).viajeros;
      expect(viajeros[0]).toMatchObject({
        silla: destino,
        cambioSillaUsado: true,
      });
      expect(viajeros[1]).toMatchObject({
        silla: primera.viajeros[1].silla,
        cambioSillaUsado: false,
      });
      const despues = (
        await Promise.all(
          [0, 1].map((i) => sillaDeTiquete(ds, e.idsTiquete[i])),
        )
      ).map((s) => s?.numero);
      expect(despues).toEqual(sillas);
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(2);
      expect(await infraccionesDeSillas(ds)).toBe(0);

      const nuevoToken = (segunda.body as Avance).token;
      const otro = ['20B', '21C'].find(
        (s) => !viajeros.some((v) => v.silla === s),
      ) as string;
      const repetido = await cambiar(nuevoToken, 0, otro).expect(409);
      expect(repetido.body).toMatchObject({ codigo: 'CAMBIO_SILLA_USADO' });
      await cambiar(nuevoToken, 1, otro).expect(200);
    });

    it('devuelve un token nuevo que sirve para confirmar y no es el de la búsqueda', async () => {
      const e = await crearEscenario(ds);
      const { token } = await abrir(e);
      const r = await iniciar(token, [bloqueDe(e, 0)]).expect(200);
      expect((r.body as Avance).token).not.toBe(token);
    });

    it('sin el token, con un token vencido, ajeno o de sesión responde 409 CHECKIN_VENCIDO', async () => {
      const e = await crearEscenario(ds);
      const cuerpo = [bloqueDe(e, 0)];
      const sesion = firmarToken(e.cuenta.id);
      for (const token of [null, 'basura', sesion]) {
        const r = await iniciar(token, cuerpo).expect(409);
        expect(r.body).toMatchObject({
          codigo: 'CHECKIN_VENCIDO',
          mensaje: 'Tu check-in se venció. Busca tu reserva otra vez.',
        });
      }
    });

    it('un token de check-in no sirve como sesión en una ruta protegida', async () => {
      const e = await crearEscenario(ds);
      const { token } = await abrir(e);
      await http()
        .get('/api/usuarios/yo')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
      await http()
        .get('/api/compras')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });
  });

  describe('criterio 5: datos que no coinciden', () => {
    it('un documento distinto: 400, nadie recibe silla y no cambia nada', async () => {
      const e = await crearEscenario(ds);
      const { token } = await abrir(e);
      const r = await iniciar(token, [
        bloqueDe(e, 0),
        bloqueDe(e, 1, '1088000009'),
      ]).expect(400);
      expect(r.body).toMatchObject({
        codigo: 'DATOS_NO_COINCIDEN',
        mensaje:
          'Los datos de Laura Gómez Ríos no coinciden con los de la reserva',
        errores: [{ campo: 'bloques.1' }],
      });
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
      expect(await sillaDeTiquete(ds, e.idsTiquete[0])).toBeNull();
    });

    it('el documento se compara sin mayúsculas, tildes ni espacios', async () => {
      const e = await crearEscenario(ds, {
        viajeros: [
          { nombres: 'Ana', apellidos: 'Pérez', documento: 'AB12345' },
        ],
        cuenta: await crearCuenta(ds),
      });
      const { token } = await buscar(e.codigoReserva, 'ab 123-45')
        .expect(200)
        .then((r) => r.body as Resumen);
      await iniciar(token, [
        {
          idTiquete: e.idsTiquete[0],
          documento: ' áb 12345 ',
          correo: 'a@correo.co',
        },
      ]).expect(200);
    });

    it('un documento vacío o un correo inválido o repetido son 400 de validación', async () => {
      const e = await crearEscenario(ds);
      const { token } = await abrir(e);
      const ok = bloqueDe(e, 0);
      for (const bloques of [
        [{ ...ok, documento: '' }],
        [{ ...ok, correo: 'no-es-correo' }],
        [{ ...ok, correo: `${'a'.repeat(250)}@correo.co` }],
        [{ ...ok, idTiquete: 'no-uuid' }],
        [],
        [ok, ok],
        undefined,
      ]) {
        const r = await iniciar(token, bloques);
        expect(r.status).toBe(400);
        expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
      }
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(0);
    });

    it('un tiquete de otra reserva no coincide', async () => {
      const e = await crearEscenario(ds);
      const otra = await crearEscenario(ds, {
        viajeros: [
          { nombres: 'Otro', apellidos: 'Viajero', documento: '5550001' },
        ],
      });
      const { token } = await abrir(e);
      const r = await iniciar(token, [
        {
          idTiquete: otra.idsTiquete[0],
          documento: '5550001',
          correo: 'o@correo.co',
        },
      ]).expect(400);
      expect(r.body).toMatchObject({ codigo: 'DATOS_NO_COINCIDEN' });
    });
  });

  describe('criterio 6: confirmar', () => {
    it('crea un CHECKIN RAPIDO por viajera, sin cliente, con QR distintos y el correo escrito; manda el PDF a cada una', async () => {
      const e = await crearEscenario(ds);
      const avance = await iniciarAlgunos(e, [0, 1]);
      const r = await confirmar(avance.token).expect(200);
      const respuesta = r.body as Avance;
      expect(respuesta.viajeros.map((v) => [v.nombre, v.estado])).toEqual([
        ['Camila Restrepo', 'HECHO'],
        ['Laura Gómez Ríos', 'HECHO'],
        ['Mateo Suárez', 'ELEGIBLE'],
      ]);

      const filas = await filasCheckin();
      expect(filas).toHaveLength(2);
      expect(filas.map((f) => f.correo_pasabordo)).toEqual([
        'camila@correo.co',
        'laura@correo.co',
      ]);
      for (const f of filas) {
        expect(f).toMatchObject({
          modalidad: 'RAPIDO',
          id_cliente: null,
          estado: 'CONFIRMADO',
        });
        expect(f.codigo_qr).toHaveLength(32);
      }
      expect(new Set(filas.map((f) => f.codigo_qr)).size).toBe(2);

      await esperarCorreos();
      const correos = [...correo.correosEnMemoria()].sort((a, b) =>
        a.para.localeCompare(b.para),
      );
      expect(correos.map((c) => c.para)).toEqual([
        'camila@correo.co',
        'laura@correo.co',
      ]);
      const embarque = horaVuelo(
        new Date(e.salida.getTime() - 40 * 60_000),
        'America/Bogota',
        'Pereira',
      );
      for (const c of correos) {
        expect(c.asunto).toBe(`Tu pasabordo del vuelo ${e.codigoVuelo}`);
        expect(c.html).toContain('Puerta: Por asignar');
        expect(c.html).toContain(`Hora de embarque: ${embarque.hora}`);
        expect(c.adjuntos).toHaveLength(1);
        expect(c.adjuntos?.[0].nombre).toMatch(
          new RegExp(`^pasabordo-${e.codigoReserva}-\\d{1,2}[A-F]\\.pdf$`),
        );
        expect(c.adjuntos?.[0].contenido.subarray(0, 5).toString()).toBe(
          '%PDF-',
        );
      }
    });

    it('la silla del correo es la de la confirmación', async () => {
      const e = await crearEscenario(ds);
      const avance = await iniciarAlgunos(e, [0]);
      await confirmar(avance.token).expect(200);
      await esperarCorreos();
      expect(correo.ultimoCorreo()?.adjuntos?.[0].nombre).toBe(
        `pasabordo-${e.codigoReserva}-${avance.viajeros[0].silla}.pdf`,
      );
    });

    it('si el envío falla, el check-in sigue confirmado y la respuesta es 200', async () => {
      const e = await crearEscenario(ds);
      const avance = await iniciarAlgunos(e, [0, 1]);
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      jest
        .spyOn(app.get(PasabordoService), 'generarPdf')
        .mockRejectedValue(new Error('falla del PDF'));
      await confirmar(avance.token).expect(200);
      await esperarCorreos();
      expect(await filasCheckin()).toHaveLength(2);
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('una segunda confirmación de las mismas responde que el check-in ya está hecho y no duplica nada', async () => {
      const e = await crearEscenario(ds);
      const avance = await iniciarAlgunos(e, [0, 1]);
      await confirmar(avance.token).expect(200);
      await esperarCorreos();
      const r = await confirmar(avance.token).expect(409);
      expect(r.body).toMatchObject({
        codigo: 'CHECKIN_NO_DISPONIBLE',
        mensaje: 'Camila Restrepo ya hizo el check-in.',
      });
      await esperarCorreos();
      expect(await filasCheckin()).toHaveLength(2);
      expect(correo.correosEnMemoria()).toHaveLength(2);
    });

    it('sin iniciar (token sin tiquetes) pide iniciar el check-in', async () => {
      const e = await crearEscenario(ds);
      const { token } = await abrir(e);
      const r = await confirmar(token).expect(409);
      expect(r.body).toMatchObject({ codigo: 'CHECKIN_NO_DISPONIBLE' });
      expect(await filasCheckin()).toHaveLength(0);
    });

    it('se puede hacer un subconjunto y el resto después; con todos hechos la reserva queda COMPLETO', async () => {
      const e = await crearEscenario(ds);
      await confirmar((await iniciarAlgunos(e, [0, 1])).token).expect(200);
      expect((await abrir(e)).estado).toBe('DISPONIBLE');
      await confirmar((await iniciarAlgunos(e, [2])).token).expect(200);
      const resumen = await abrir(e);
      expect(resumen.estado).toBe('COMPLETO');
      expect(resumen.viajeros.every((v) => v.estado === 'HECHO')).toBe(true);
      expect(await filasCheckin()).toHaveLength(3);
      // Iniciar a quien ya hizo el check-in no es posible.
      const r = await iniciar(resumen.token, [bloqueDe(e, 0)]).expect(409);
      expect(r.body).toMatchObject({
        mensaje: 'Camila Restrepo ya hizo el check-in.',
      });
    });

    it('un correo de un viajero repetido en dos bloques manda dos correos', async () => {
      const e = await crearEscenario(ds);
      const { token } = await abrir(e);
      const bloques = [0, 1].map((i) => ({
        ...bloqueDe(e, i),
        correo: 'grupo@correo.co',
      }));
      const r = await iniciar(token, bloques).expect(200);
      await confirmar((r.body as Avance).token).expect(200);
      await esperarCorreos();
      expect(correo.correosEnMemoria().map((c) => c.para)).toEqual([
        'grupo@correo.co',
        'grupo@correo.co',
      ]);
    });
  });

  describe('criterio 7: la ventana cierra o la compra se cancela entre los pasos', () => {
    it('no se crea ningún CHECKIN, se dice la hora de cierre y las sillas siguen asignadas', async () => {
      const e = await crearEscenario(ds);
      const avance = await iniciarAlgunos(e, [0, 1]);
      // La salida se adelanta: el cierre (1 h antes) ya pasó.
      await ds.query(
        `UPDATE vuelo SET llegada = now() + interval '30 minutes' + (llegada - salida),
                          salida = now() + interval '30 minutes'
         WHERE codigo_vuelo = $1`,
        [e.codigoVuelo],
      );
      const r = await confirmar(avance.token).expect(409);
      const cuerpo = r.body as CuerpoError;
      expect(cuerpo.codigo).toBe('CHECKIN_NO_DISPONIBLE');
      expect(cuerpo.mensaje).toMatch(
        /^El check-in de este vuelo cerró entre un paso y el otro \(\d{2}\/\d{2}\/\d{4} a las \d{2}:\d{2}, hora de Pereira, UTC-5\)\. No se confirmó ningún pasabordo; tus sillas siguen asignadas\.$/,
      );
      expect(await filasCheckin()).toHaveLength(0);
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(2);
      expect(await sillaDeTiquete(ds, e.idsTiquete[0])).not.toBeNull();
      await esperarCorreos();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('si la compra se cancela entre los pasos tampoco se confirma nada', async () => {
      const e = await crearEscenario(ds);
      const avance = await iniciarAlgunos(e, [0]);
      await ds.query(
        `UPDATE reserva SET estado = 'CANCELADA', fecha_cancelacion = now() WHERE id_reserva = $1`,
        [e.idReserva],
      );
      const r = await confirmar(avance.token).expect(409);
      expect(r.body).toMatchObject({
        codigo: 'CHECKIN_NO_DISPONIBLE',
        mensaje: 'Esta compra fue cancelada.',
      });
      expect(await filasCheckin()).toHaveLength(0);
    });

    it('un token vencido al confirmar responde 409 CHECKIN_VENCIDO', async () => {
      const e = await crearEscenario(ds);
      await iniciarAlgunos(e, [0]);
      const r = await confirmar('vencido').expect(409);
      expect(r.body).toMatchObject({ codigo: 'CHECKIN_VENCIDO' });
    });
  });

  describe('descarga del pasabordo con el token (clarificación 2)', () => {
    it('con el token de la reserva se descarga el de cualquier viajero con check-in confirmado', async () => {
      const e = await crearEscenario(ds);
      const avance = await iniciarAlgunos(e, [0, 1]);
      const confirmada = (await confirmar(avance.token).expect(200))
        .body as Avance;
      for (const i of [0, 1]) {
        const r = await descargar(confirmada.token, e.idsTiquete[i])
          .buffer(true)
          .parse((res, cb) => {
            const trozos: Buffer[] = [];
            res.on('data', (t: Buffer) => trozos.push(t));
            res.on('end', () => cb(null, Buffer.concat(trozos)));
          })
          .expect(200);
        expect(r.headers['content-type']).toContain('application/pdf');
        expect(r.headers['content-disposition']).toBe(
          `attachment; filename="pasabordo-${e.codigoReserva}-${confirmada.viajeros[i].silla}.pdf"`,
        );
        expect((r.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      }
    });

    it('también con el token de la búsqueda (sin iniciar), para quien ya hizo el check-in', async () => {
      const e = await crearEscenario(ds);
      await confirmar((await iniciarAlgunos(e, [0])).token).expect(200);
      const { token } = await abrir(e);
      await descargar(token, e.idsTiquete[0]).expect(200);
    });

    it('un tiquete sin check-in confirmado responde 404', async () => {
      const e = await crearEscenario(ds);
      await confirmar((await iniciarAlgunos(e, [0])).token).expect(200);
      const { token } = await abrir(e);
      const r = await descargar(token, e.idsTiquete[2]).expect(404);
      expect(r.body).toMatchObject({ codigo: 'NO_ENCONTRADO' });
      await descargar(token, 'no-uuid').expect(404);
    });

    it('un token de otra reserva no descarga el pasabordo ajeno', async () => {
      const e = await crearEscenario(ds);
      await confirmar((await iniciarAlgunos(e, [0])).token).expect(200);
      const otra = await crearEscenario(ds, {
        viajeros: [
          { nombres: 'Otro', apellidos: 'Viajero', documento: '5550001' },
        ],
      });
      const { token } = await buscar(otra.codigoReserva, '5550001')
        .expect(200)
        .then((r) => r.body as Resumen);
      await descargar(token, e.idsTiquete[0]).expect(404);
    });

    it('sin token o con un token vencido responde 409 CHECKIN_VENCIDO', async () => {
      const e = await crearEscenario(ds);
      await confirmar((await iniciarAlgunos(e, [0])).token).expect(200);
      for (const token of [null, 'vencido']) {
        const r = await descargar(token, e.idsTiquete[0]).expect(409);
        expect(r.body).toMatchObject({ codigo: 'CHECKIN_VENCIDO' });
      }
    });
  });
});
