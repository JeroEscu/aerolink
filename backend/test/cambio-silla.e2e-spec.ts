import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { numeroDeEtiqueta } from '../src/check-in/dominio/cabina';
import { TipoVuelo } from '../src/common/enums/tipo-vuelo.enum';
import { Clase } from '../src/common/enums/clase.enum';
import { CorreoService } from '../src/correo/correo.service';
import {
  CAMILA,
  Escenario,
  crearEscenario,
  hacerCheckin,
  infraccionesDeSillas,
  sillasOcupadas,
} from './utilidades/check-in-prueba';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

interface ElementoMapa {
  tipo: 'SILLA' | 'HUECO' | 'PASILLO';
  etiqueta?: string;
  estado?: string;
}

interface Mapa {
  tipoVuelo: string;
  clase: string;
  sillaActual: string;
  cambioSillaUsado: boolean;
  filas: { fila: number; elementos: ElementoMapa[] }[];
}

interface Viajero {
  idTiquete: string;
  silla: string | null;
  cambioSillaUsado: boolean;
}

const NAC = TipoVuelo.NACIONAL;
const num = (etiqueta: string, tipo = NAC): number =>
  numeroDeEtiqueta(tipo, etiqueta) as number;

/**
 * Cambio de silla (e2e, HU-24 criterios 1 a 7): mapa por filas con huecos y
 * pasillos, un cambio único por tiquete, silla tomada por otro, ventana y compra.
 * Las pruebas de concurrencia (criterio 8) están en `check-in-concurrencia`.
 */
describe('Cambio de silla (e2e, HU-24)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;

  const http = () => request(app.getHttpServer());
  const abrir = async (e: Escenario): Promise<string> => {
    const r = await http()
      .post('/api/check-in/rapido')
      .send({
        codigoReserva: e.codigoReserva,
        documento: e.viajeros[0].documento,
      })
      .expect(200);
    return (r.body as { token: string }).token;
  };
  /** Abre el check-in rápido e inicia a los viajeros indicados; devuelve el token con tiquetes. */
  const iniciar = async (e: Escenario, indices = [0]): Promise<string> => {
    const token = await abrir(e);
    const r = await http()
      .post('/api/check-in/iniciar')
      .set('X-Checkin-Token', token)
      .send({
        bloques: indices.map((i) => ({
          idTiquete: e.idsTiquete[i],
          documento: e.viajeros[i].documento,
          correo: `${e.viajeros[i].nombres.toLowerCase()}@correo.co`,
        })),
      })
      .expect(200);
    return (r.body as { token: string }).token;
  };
  const mapa = (token: string | null, idTiquete: string) => {
    const r = http().get(`/api/check-in/tiquetes/${idTiquete}/mapa`);
    return token ? r.set('X-Checkin-Token', token) : r;
  };
  const cambiar = (token: string | null, idTiquete: string, silla: unknown) => {
    const r = http().put(`/api/check-in/tiquetes/${idTiquete}/silla`);
    return (token ? r.set('X-Checkin-Token', token) : r).send({ silla });
  };
  const elemento = (m: Mapa, etiqueta: string) =>
    m.filas
      .flatMap((f) => f.elementos)
      .find((x) => x.tipo === 'SILLA' && x.etiqueta === etiqueta);
  const estadoDeSilla = async (
    e: Escenario,
    etiqueta: string,
    tipo = NAC,
  ): Promise<string> => {
    const f: { estado: string }[] = await ds.query(
      `SELECT estado FROM silla WHERE codigo_vuelo = $1 AND numero = $2`,
      [e.codigoVuelo, num(etiqueta, tipo)],
    );
    return f[0].estado;
  };
  const filaTiquete = async (id: string) => {
    const f: { numero: number | null; cambio_silla_usado: boolean }[] =
      await ds.query(
        `SELECT s.numero, t.cambio_silla_usado FROM tiquete t
         LEFT JOIN silla s ON s.id_silla = t.id_silla WHERE t.id_tiquete = $1`,
        [id],
      );
    return f[0];
  };

  /** Camila en la 14C y Laura en la 22A (económica), las dos con silla asignada. */
  const escenarioDelCriterio1 = () =>
    crearEscenario(ds, {
      viajeros: [
        CAMILA,
        { nombres: 'Laura', apellidos: 'Gómez Ríos', documento: '1088000002' },
      ],
      sillas: [num('14C'), num('22A')],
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
  });

  describe('criterio 1: el mapa nacional', () => {
    it('28 filas con la distribución de SL5, primera clase «No disponible», la 22A de Laura «Ocupada», la 14C «Tu silla»', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0]);
      const r = await mapa(token, e.idsTiquete[0]).expect(200);
      const m = r.body as Mapa;

      expect(m).toMatchObject({
        tipoVuelo: 'NACIONAL',
        clase: 'ECONOMICA',
        sillaActual: '14C',
        cambioSillaUsado: false,
      });
      expect(m.filas.map((f) => f.fila)).toEqual(
        Array.from({ length: 28 }, (_, i) => i + 1),
      );
      const forma = (fila: number) =>
        m.filas[fila - 1].elementos
          .map((x) =>
            x.tipo === 'SILLA'
              ? x.etiqueta!.slice(-1)
              : x.tipo === 'PASILLO'
                ? '|'
                : '-',
          )
          .join('');
      expect(forma(1)).toBe('A--|---');
      expect(forma(2)).toBe('A-C|D-F');
      expect(forma(7)).toBe('A-C|D-F');
      expect(forma(8)).toBe('ABC|DEF');
      expect(forma(27)).toBe('ABC|DEF');
      expect(forma(28)).toBe('ABC|-EF');

      expect(elemento(m, '14C')?.estado).toBe('TUYA');
      expect(elemento(m, '22A')?.estado).toBe('OCUPADA');
      expect(elemento(m, '18D')?.estado).toBe('DISPONIBLE');
      // Primera clase (filas 1 a 7): otra clase.
      for (const etiqueta of ['1A', '2A', '7F']) {
        expect(elemento(m, etiqueta)?.estado).toBe('NO_DISPONIBLE');
      }
      const estados = m.filas
        .flatMap((f) => f.elementos)
        .filter((x) => x.tipo === 'SILLA')
        .map((x) => x.estado);
      expect(estados).toHaveLength(150);
      expect(estados.filter((s) => s === 'NO_DISPONIBLE')).toHaveLength(25);
      expect(estados.filter((s) => s === 'TUYA')).toHaveLength(1);
      expect(estados.filter((s) => s === 'OCUPADA')).toHaveLength(1);
      expect(estados.filter((s) => s === 'DISPONIBLE')).toHaveLength(123);
    });

    it('las sillas de otros pasajeros del mismo grupo también salen «Ocupada»', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0, 1]);
      const m = (await mapa(token, e.idsTiquete[0]).expect(200)).body as Mapa;
      expect(elemento(m, '22A')?.estado).toBe('OCUPADA');
      const deLaura = (await mapa(token, e.idsTiquete[1]).expect(200))
        .body as Mapa;
      expect(deLaura.sillaActual).toBe('22A');
      expect(elemento(deLaura, '14C')?.estado).toBe('OCUPADA');
    });

    it('no expone ids, números de silla ni datos de otros pasajeros', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0]);
      const r = await mapa(token, e.idsTiquete[0]).expect(200);
      const texto = JSON.stringify(r.body);
      expect(texto).not.toContain('numero');
      expect(texto).not.toContain('id_silla');
      expect(texto).not.toContain('Laura');
      expect(texto).not.toContain(CAMILA.documento);
    });

    it('sin token o con un token de otra reserva: 409 CHECKIN_VENCIDO o 404', async () => {
      const e = await escenarioDelCriterio1();
      const r = await mapa(null, e.idsTiquete[0]).expect(409);
      expect((r.body as { codigo: string }).codigo).toBe('CHECKIN_VENCIDO');

      // Con el token del paso previo (sin tiquetes verificados) el tiquete no está en `tiq`.
      const sinTiquetes = await abrir(e);
      await mapa(sinTiquetes, e.idsTiquete[0]).expect(404);
      // Un tiquete que no es de la reserva del token tampoco.
      const otra = await crearEscenario(ds, {
        viajeros: [
          { nombres: 'Sara', apellidos: 'Molina', documento: '1088000101' },
        ],
      });
      const tokenOtra = await iniciar(otra, [0]);
      await mapa(tokenOtra, e.idsTiquete[0]).expect(404);
      await mapa(tokenOtra, 'no-es-uuid').expect(404);
    });
  });

  describe('criterio 2: cambiar a otra silla', () => {
    it('la 18D queda OCUPADA en su tiquete, la 14C DISPONIBLE y cambio_silla_usado verdadero; el cambio de Laura sigue habilitado', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0, 1]);

      const r = await cambiar(token, e.idsTiquete[0], '18D').expect(200);
      const cuerpo = r.body as { token: string; viajero: Viajero };
      expect(cuerpo.viajero).toMatchObject({
        idTiquete: e.idsTiquete[0],
        silla: '18D',
        cambioSillaUsado: true,
      });
      expect(cuerpo.token).toEqual(expect.any(String));
      expect(await estadoDeSilla(e, '18D')).toBe('OCUPADA');
      expect(await estadoDeSilla(e, '14C')).toBe('DISPONIBLE');
      expect(await filaTiquete(e.idsTiquete[0])).toEqual({
        numero: num('18D'),
        cambio_silla_usado: true,
      });
      expect(await sillasOcupadas(ds, e.codigoVuelo)).toBe(2);

      // El mapa de Camila ya muestra su cambio usado y la 18D como suya.
      const m = (await mapa(cuerpo.token, e.idsTiquete[0]).expect(200))
        .body as Mapa;
      expect(m).toMatchObject({ sillaActual: '18D', cambioSillaUsado: true });
      expect(elemento(m, '14C')?.estado).toBe('DISPONIBLE');

      // Laura todavía puede cambiar.
      const laura = await cambiar(cuerpo.token, e.idsTiquete[1], '19a').expect(
        200,
      );
      expect((laura.body as { viajero: Viajero }).viajero).toMatchObject({
        silla: '19A',
        cambioSillaUsado: true,
      });
      expect(await infraccionesDeSillas(ds)).toBe(0);
    });
  });

  describe('criterio 3: la misma silla', () => {
    it('confirmar la actual o volver a elegirla no cambia nada ni gasta el cambio', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0, 1]);
      const r = await cambiar(token, e.idsTiquete[1], '22A').expect(200);
      expect((r.body as { viajero: Viajero }).viajero).toMatchObject({
        silla: '22A',
        cambioSillaUsado: false,
      });
      expect(await filaTiquete(e.idsTiquete[1])).toEqual({
        numero: num('22A'),
        cambio_silla_usado: false,
      });
      expect(await estadoDeSilla(e, '22A')).toBe('OCUPADA');
      // Y todavía puede cambiar a otra.
      await cambiar(token, e.idsTiquete[1], '20B').expect(200);
    });

    it('con el cambio ya usado, volver a elegir la actual sigue dando 200', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0]);
      await cambiar(token, e.idsTiquete[0], '18D').expect(200);
      await cambiar(token, e.idsTiquete[0], '18D').expect(200);
      expect(await filaTiquete(e.idsTiquete[0])).toEqual({
        numero: num('18D'),
        cambio_silla_usado: true,
      });
    });
  });

  describe('criterio 4: segundo cambio y check-in confirmado', () => {
    it('con el cambio ya usado, otro cambio da 409 CAMBIO_SILLA_USADO y la silla no cambia', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0]);
      await cambiar(token, e.idsTiquete[0], '18D').expect(200);

      const r = await cambiar(token, e.idsTiquete[0], '19F').expect(409);
      expect(r.body).toMatchObject({
        codigo: 'CAMBIO_SILLA_USADO',
        mensaje: 'Ya usaste tu único cambio de silla.',
      });
      expect((await filaTiquete(e.idsTiquete[0])).numero).toBe(num('18D'));
      expect(await estadoDeSilla(e, '19F')).toBe('DISPONIBLE');
    });

    it('con el check-in ya confirmado, el mapa y el cambio se rechazan (RF-54)', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0]);
      await hacerCheckin(ds, e, [0]);

      const m = await mapa(token, e.idsTiquete[0]).expect(409);
      expect(m.body).toMatchObject({
        codigo: 'CHECKIN_NO_DISPONIBLE',
        mensaje:
          'El check-in de este pasajero ya está confirmado; la silla no se puede cambiar.',
      });
      const c = await cambiar(token, e.idsTiquete[0], '18D').expect(409);
      expect((c.body as { codigo: string }).codigo).toBe(
        'CHECKIN_NO_DISPONIBLE',
      );
      expect((await filaTiquete(e.idsTiquete[0])).numero).toBe(num('14C'));
    });
  });

  describe('criterio 5: otra persona toma la silla', () => {
    it('409 SILLA_NO_DISPONIBLE, el mapa la muestra «Ocupada» y el cambio no se gasta', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0]);
      // Otro pasajero la toma mientras Camila la elegía.
      await ds.query(
        `UPDATE silla SET estado = 'OCUPADA' WHERE codigo_vuelo = $1 AND numero = $2`,
        [e.codigoVuelo, num('18D')],
      );

      const r = await cambiar(token, e.idsTiquete[0], '18D').expect(409);
      expect(r.body).toMatchObject({
        codigo: 'SILLA_NO_DISPONIBLE',
        mensaje: 'Otro pasajero tomó esa silla. Elige otra.',
      });
      expect(await filaTiquete(e.idsTiquete[0])).toEqual({
        numero: num('14C'),
        cambio_silla_usado: false,
      });
      const m = (await mapa(token, e.idsTiquete[0]).expect(200)).body as Mapa;
      expect(elemento(m, '18D')?.estado).toBe('OCUPADA');
      expect(m.cambioSillaUsado).toBe(false);
      // Y puede elegir otra libre.
      await cambiar(token, e.idsTiquete[0], '18E').expect(200);
    });
  });

  describe('criterio 6: ventana cerrada o compra cancelada', () => {
    it('con la ventana cerrada entre el paso 1 y el cambio, el mapa y el cambio dan 409 con la hora de cierre', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0]);
      // Faltan 30 minutos: el check-in nacional cerró 1 hora antes.
      await ds.query(
        `UPDATE vuelo SET salida = now() + interval '30 minutes',
                         llegada = now() + interval '30 minutes' + duracion_minutos * interval '1 minute'
         WHERE codigo_vuelo = $1`,
        [e.codigoVuelo],
      );
      for (const r of [
        await mapa(token, e.idsTiquete[0]).expect(409),
        await cambiar(token, e.idsTiquete[0], '18D').expect(409),
      ]) {
        const cuerpo = r.body as { codigo: string; mensaje: string };
        expect(cuerpo.codigo).toBe('CHECKIN_NO_DISPONIBLE');
        expect(cuerpo.mensaje).toMatch(
          /^El check-in de este vuelo cerró el \d{2}\/\d{2}\/\d{4} a las \d{2}:\d{2}, hora de Pereira \(UTC-5\)\.$/,
        );
      }
      expect((await filaTiquete(e.idsTiquete[0])).numero).toBe(num('14C'));
    });

    it('con la compra cancelada, 409 «Esta compra fue cancelada.»', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0]);
      await ds.query(
        `UPDATE reserva SET estado = 'CANCELADA', fecha_cancelacion = now() WHERE id_reserva = $1`,
        [e.idReserva],
      );
      const r = await cambiar(token, e.idsTiquete[0], '18D').expect(409);
      expect(r.body).toMatchObject({
        codigo: 'CHECKIN_NO_DISPONIBLE',
        mensaje: 'Esta compra fue cancelada.',
      });
      await mapa(token, e.idsTiquete[0]).expect(409);
    });

    it('con el vuelo cancelado, 409 «Este vuelo fue cancelado.»', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0]);
      await ds.query(
        `UPDATE vuelo SET estado = 'CANCELADO' WHERE codigo_vuelo = $1`,
        [e.codigoVuelo],
      );
      const r = await mapa(token, e.idsTiquete[0]).expect(409);
      expect((r.body as { mensaje: string }).mensaje).toBe(
        'Este vuelo fue cancelado.',
      );
    });
  });

  describe('validación del cuerpo y de la silla', () => {
    it('una etiqueta mal escrita o vacía da 400 con su mensaje', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0]);
      for (const silla of ['', 'abc', '18', '123A', 18, null, undefined]) {
        const r = await cambiar(token, e.idsTiquete[0], silla).expect(400);
        expect((r.body as { codigo: string }).codigo).toBe('VALIDACION');
      }
    });

    it('una silla que no existe (1B, 29A) o de otra clase (1A) da 400 y no cambia nada', async () => {
      const e = await escenarioDelCriterio1();
      const token = await iniciar(e, [0]);
      for (const silla of ['1B', '29A']) {
        const r = await cambiar(token, e.idsTiquete[0], silla).expect(400);
        expect((r.body as { mensaje: string }).mensaje).toBe(
          'Esa silla no existe en este vuelo.',
        );
      }
      const otraClase = await cambiar(token, e.idsTiquete[0], '1A').expect(400);
      expect((otraClase.body as { mensaje: string }).mensaje).toBe(
        'Esa silla no es de tu clase.',
      );
      expect(await filaTiquete(e.idsTiquete[0])).toEqual({
        numero: num('14C'),
        cambio_silla_usado: false,
      });
    });
  });

  describe('check-in identificado', () => {
    it('un token IDENTIFICADO exige la sesión del mismo cliente para el mapa y el cambio', async () => {
      const e = await escenarioDelCriterio1();
      const sesion = firmarToken(e.cuenta.id);
      const abierto = await http()
        .get(`/api/compras/${e.idReserva}/check-in`)
        .set('Authorization', `Bearer ${sesion}`)
        .expect(200);
      const inicio = await http()
        .post('/api/check-in/iniciar')
        .set('Authorization', `Bearer ${sesion}`)
        .set('X-Checkin-Token', (abierto.body as { token: string }).token)
        .send({
          bloques: [
            {
              idTiquete: e.idsTiquete[0],
              documento: CAMILA.documento,
              correo: 'camila@correo.co',
            },
          ],
        })
        .expect(200);
      const token = (inicio.body as { token: string }).token;

      await mapa(token, e.idsTiquete[0]).expect(403);
      await cambiar(token, e.idsTiquete[0], '18D').expect(403);
      await http()
        .get(`/api/check-in/tiquetes/${e.idsTiquete[0]}/mapa`)
        .set('Authorization', `Bearer ${sesion}`)
        .set('X-Checkin-Token', token)
        .expect(200);
      const r = await http()
        .put(`/api/check-in/tiquetes/${e.idsTiquete[0]}/silla`)
        .set('Authorization', `Bearer ${sesion}`)
        .set('X-Checkin-Token', token)
        .send({ silla: '18D' })
        .expect(200);
      expect((r.body as { viajero: Viajero }).viajero.silla).toBe('18D');
    });
  });

  describe('criterio 7: el mapa internacional', () => {
    it('R000130 en primera: filas 1 a 12 A │ D G │ K, fila 13 A │ – │ K, la económica «No disponible» y las filas 14 a 36', async () => {
      const e = await crearEscenario(ds, {
        origen: 'Bogotá',
        destino: 'Madrid',
        horasParaSalir: 20,
        clase: Clase.PRIMERA,
        viajeros: [CAMILA],
      });
      expect(e.tipoVuelo).toBe(TipoVuelo.INTERNACIONAL);
      const token = await iniciar(e, [0]);
      const m = (await mapa(token, e.idsTiquete[0]).expect(200)).body as Mapa;

      expect(m).toMatchObject({ tipoVuelo: 'INTERNACIONAL', clase: 'PRIMERA' });
      expect(m.filas.map((f) => f.fila)).toEqual(
        Array.from({ length: 36 }, (_, i) => i + 1),
      );
      const forma = (fila: number) =>
        m.filas[fila - 1].elementos
          .map((x) =>
            x.tipo === 'SILLA'
              ? x.etiqueta!.slice(-1)
              : x.tipo === 'PASILLO'
                ? '|'
                : '-',
          )
          .join('');
      for (let fila = 1; fila <= 12; fila++) {
        expect(forma(fila)).toBe('A|DG|K');
      }
      expect(forma(13)).toBe('A|--|K');
      for (let fila = 14; fila <= 35; fila++) {
        expect(forma(fila)).toBe('ABC|DEG|HJK');
      }
      expect(forma(36)).toBe('---|D-G|---');

      const sillas = m.filas
        .flatMap((f) => f.elementos)
        .filter((x) => x.tipo === 'SILLA');
      expect(sillas).toHaveLength(250);
      expect(sillas.filter((s) => s.estado === 'NO_DISPONIBLE')).toHaveLength(
        200,
      );
      expect(sillas.filter((s) => s.estado === 'TUYA')).toHaveLength(1);
      expect(sillas.filter((s) => s.estado === 'DISPONIBLE')).toHaveLength(49);
      expect(elemento(m, '36D')?.estado).toBe('NO_DISPONIBLE');
      expect(elemento(m, m.sillaActual)?.estado).toBe('TUYA');
    });

    it('cambiar en el internacional: la 13K (primera) sí; la 14A (económica) no', async () => {
      const e = await crearEscenario(ds, {
        origen: 'Bogotá',
        destino: 'Madrid',
        clase: Clase.PRIMERA,
        viajeros: [CAMILA],
        sillas: [num('2A', TipoVuelo.INTERNACIONAL)],
      });
      const token = await iniciar(e, [0]);
      await cambiar(token, e.idsTiquete[0], '14A').expect(400);
      const r = await cambiar(token, e.idsTiquete[0], '13K').expect(200);
      expect((r.body as { viajero: Viajero }).viajero.silla).toBe('13K');
      expect(await estadoDeSilla(e, '2A', TipoVuelo.INTERNACIONAL)).toBe(
        'DISPONIBLE',
      );
      expect(await infraccionesDeSillas(ds)).toBe(0);
    });
  });
});
