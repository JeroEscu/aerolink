import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearCliente,
  crearPromocion,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

interface Hora {
  instante: string;
  fecha: string;
  hora: string;
  ciudad: string;
  zona: string;
}

interface Destacado {
  codigo: number;
  tipo: string;
  origen: string;
  destino: string;
  salida: Hora;
  costoDesde: number;
  promocion: number | null;
  precioDesde: number;
  imagenUrl: string;
}

interface Ficha {
  codigo: number;
  estado: string;
  tipo: string;
  origen: string;
  destino: string;
  salida: Hora;
  llegada: Hora;
  duracionMinutos: number;
  imagenUrl: string;
  visible: boolean;
  agotado: boolean;
  promocion: number | null;
  clases: {
    ECONOMICA: { costo: number; precio: number; cupos: number };
    PRIMERA: { costo: number; precio: number; cupos: number };
  } | null;
}

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const dentroDe = (ms: number) => new Date(Date.now() + ms);
const CLAVE = 'vuelos/0123abcd-0123-0123-0123-0123456789ab.png';

describe('Vuelos públicos: inicio y ficha (e2e, RF-38)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  const http = () => request(app.getHttpServer());
  const destacados = () => http().get('/api/vuelos/destacados');
  const codigos = (r: { body: unknown }) =>
    (r.body as Destacado[]).map((v) => v.codigo);

  /** Vende todas las sillas pedidas de una clase en una reserva PAGADA. */
  const vender = async (
    codigoVuelo: number,
    clase: Clase,
    cantidad: number,
  ) => {
    const cliente = await crearCliente(ds);
    await crearReserva(ds, {
      codigoVuelo,
      idCliente: cliente,
      estado: EstadoReserva.PAGADA,
      tiquetes: Array.from({ length: cantidad }, () => ({ clase })),
    });
  };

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
  });

  describe('GET /api/vuelos/destacados', () => {
    it('B5.1: con 8 vuelos visibles trae los 6 de mayor código, en orden descendente', async () => {
      const creados: number[] = [];
      for (let i = 0; i < 8; i++) {
        creados.push(
          (await crearVuelo(ds, { salida: dentroDe((i + 2) * DIA) })).codigo,
        );
      }
      const r = await destacados().expect(200);
      expect(codigos(r)).toEqual([...creados].reverse().slice(0, 6));
    });

    it('B5.2: no aparecen CANCELADO, REALIZADO, PROGRAMADO pasado, nacional a menos de 1 h ni internacional a menos de 3 h', async () => {
      await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        estado: EstadoVuelo.CANCELADO,
      });
      await crearVuelo(ds, {
        salida: dentroDe(-2 * DIA),
        estado: EstadoVuelo.REALIZADO,
      });
      await crearVuelo(ds, { salida: dentroDe(-HORA) });
      await crearVuelo(ds, { salida: dentroDe(30 * MIN) });
      await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Londres',
        salida: dentroDe(2 * HORA),
      });
      expect(codigos(await destacados().expect(200))).toEqual([]);
      // Fuera del cierre sí aparecen.
      const nacional = await crearVuelo(ds, { salida: dentroDe(90 * MIN) });
      const internacional = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Londres',
        salida: dentroDe(4 * HORA),
      });
      expect(codigos(await destacados().expect(200))).toEqual([
        internacional.codigo,
        nacional.codigo,
      ]);
    });

    it('R7.1: el vuelo de mayor código agotado en las dos clases no sale y los 6 siguientes con cupo llenan la lista sin huecos', async () => {
      const creados: number[] = [];
      for (let i = 0; i < 8; i++) {
        creados.push(
          (await crearVuelo(ds, { salida: dentroDe((i + 2) * DIA) })).codigo,
        );
      }
      const agotado = creados[7];
      await vender(agotado, Clase.PRIMERA, 25);
      await vender(agotado, Clase.ECONOMICA, 125);
      const r = await destacados().expect(200);
      expect(codigos(r)).toEqual([6, 5, 4, 3, 2, 1].map((i) => creados[i]));
      expect(codigos(r)).not.toContain(agotado);
    }, 60_000);

    it('R7.2: con una sola clase en 0 sí aparece; «desde» es de primera si la económica está en 0 y, si no, de económica', async () => {
      const sinPrimera = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        costoEconomica: 200000,
        costoPrimera: 500000,
      });
      const sinEconomica = await crearVuelo(ds, {
        salida: dentroDe(3 * DIA),
        costoEconomica: 200000,
        costoPrimera: 500000,
      });
      await vender(sinPrimera.codigo, Clase.PRIMERA, 25);
      await vender(sinEconomica.codigo, Clase.ECONOMICA, 125);
      await crearPromocion(ds, sinEconomica.codigo, 20);
      const r = await destacados().expect(200);
      const por = new Map((r.body as Destacado[]).map((v) => [v.codigo, v]));
      expect(por.get(sinPrimera.codigo)).toMatchObject({
        costoDesde: 200000,
        precioDesde: 200000,
        promocion: null,
      });
      expect(por.get(sinEconomica.codigo)).toMatchObject({
        costoDesde: 500000,
        precioDesde: 400000,
        promocion: 20,
      });
    }, 60_000);

    it('R7.3: con solo 3 vuelos con cupo entre varios agotados vuelven esos 3', async () => {
      const con: number[] = [];
      for (let i = 0; i < 5; i++) {
        const v = await crearVuelo(ds, { salida: dentroDe((i + 2) * DIA) });
        if (i % 2 === 0) {
          con.push(v.codigo);
        } else {
          await vender(v.codigo, Clase.PRIMERA, 25);
          await vender(v.codigo, Clase.ECONOMICA, 125);
        }
      }
      expect(codigos(await destacados().expect(200))).toEqual(
        [...con].reverse(),
      );
    }, 90_000);

    it('R7.3: si todos los vuelos visibles están agotados devuelve una lista vacía', async () => {
      const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      await vender(v.codigo, Clase.PRIMERA, 25);
      await vender(v.codigo, Clase.ECONOMICA, 125);
      expect((await destacados().expect(200)).body).toEqual([]);
    }, 60_000);

    it('R7.6: la ficha de un agotado sigue igual (la búsqueda la cubre busqueda-vuelos.e2e-spec)', async () => {
      const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      await vender(v.codigo, Clase.PRIMERA, 25);
      await vender(v.codigo, Clase.ECONOMICA, 125);
      const f = (await http().get(`/api/vuelos/${v.codigo}`).expect(200))
        .body as Ficha;
      expect(f.agotado).toBe(true);
      expect(f.clases?.ECONOMICA.cupos).toBe(0);
    }, 60_000);

    it('B5.4: sin imagen usa la predeterminada del destino; con imagen, la URL desde la clave', async () => {
      const sin = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const con = await crearVuelo(ds, {
        salida: dentroDe(3 * DIA),
        imagen: CLAVE,
      });
      const r = await destacados().expect(200);
      const porCodigo = new Map(
        (r.body as Destacado[]).map((v) => [v.codigo, v]),
      );
      expect(porCodigo.get(sin.codigo)?.imagenUrl).toMatch(
        /\/predeterminadas\/ciudades\/bogota\.png$/,
      );
      expect(porCodigo.get(con.codigo)?.imagenUrl).toMatch(
        /\/archivos\/vuelos\/0123abcd-0123-0123-0123-0123456789ab\.png$/,
      );
      expect(JSON.stringify(r.body)).not.toContain('"imagen"');
    });

    it('E4: destacados y ficha usan la imagen de la ciudad destino, la genérica o la propia', async () => {
      const medellin = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        destino: 'Medellín',
      });
      const barranquilla = await crearVuelo(ds, {
        salida: dentroDe(3 * DIA),
        destino: 'Barranquilla',
      });
      const propia = await crearVuelo(ds, {
        salida: dentroDe(4 * DIA),
        destino: 'Medellín',
        imagen: CLAVE,
      });
      const r = await destacados().expect(200);
      const url = new Map(
        (r.body as Destacado[]).map((v) => [v.codigo, v.imagenUrl]),
      );
      expect(url.get(medellin.codigo)).toMatch(
        /\/predeterminadas\/ciudades\/medellin\.png$/,
      );
      expect(url.get(barranquilla.codigo)).toMatch(
        /\/predeterminadas\/vuelo1\.jpg$/,
      );
      expect(url.get(propia.codigo)).toMatch(/\/archivos\/vuelos\//);
      const ficha = await http()
        .get(`/api/vuelos/${medellin.codigo}`)
        .expect(200);
      expect((ficha.body as { imagenUrl: string }).imagenUrl).toMatch(
        /\/predeterminadas\/ciudades\/medellin\.png$/,
      );
    });

    it('B5.5: todos los roles y el visitante reciben lo mismo, sin sesión', async () => {
      await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const esperado: unknown = (await destacados().expect(200)).body;
      const cuentas = [
        await crearCuenta(ds),
        await crearCuenta(ds, {
          tipo: TipoUsuario.ADMINISTRADOR,
          datosPersonales: true,
        }),
        await crearCuenta(ds, { tipo: TipoUsuario.ROOT }),
        await crearCuenta(ds, {
          tipo: TipoUsuario.ADMINISTRADOR,
          estado: EstadoUsuario.PENDIENTE_REGISTRO,
          datosPersonales: false,
        }),
      ];
      for (const c of cuentas) {
        const r = await destacados()
          .set('Authorization', `Bearer ${firmarToken(c.id)}`)
          .expect(200);
        expect(r.body).toEqual(esperado);
      }
    });

    it('B5.6: cada tarjeta trae la salida en la hora del origen con la zona y solo los campos públicos', async () => {
      const v = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Londres',
        salida: dentroDe(5 * DIA),
        costoEconomica: 3350000,
        costoPrimera: 7600000,
      });
      const r = await destacados().expect(200);
      const [t] = r.body as Destacado[];
      expect(t).toMatchObject({
        codigo: v.codigo,
        tipo: 'INTERNACIONAL',
        origen: 'Medellín',
        destino: 'Londres',
        costoDesde: 3350000,
        promocion: null,
        precioDesde: 3350000,
      });
      expect(t.salida).toMatchObject({ ciudad: 'Medellín', zona: 'UTC-5' });
      expect(t.salida.instante).toBe(v.salida.toISOString());
      expect(Object.keys(t).sort()).toEqual(
        [
          'codigo',
          'costoDesde',
          'destino',
          'imagenUrl',
          'origen',
          'precioDesde',
          'promocion',
          'salida',
          'tipo',
        ].sort(),
      );
    });

    it('HU-13 (C2): con 10 % y 25 % activas muestra solo 25 %: costo base, porcentaje y precio final', async () => {
      const v = await crearVuelo(ds, {
        salida: dentroDe(3 * DIA),
        costoEconomica: 210000,
        costoPrimera: 480000,
      });
      await crearPromocion(ds, v.codigo, 10);
      await crearPromocion(ds, v.codigo, 25);
      await crearPromocion(ds, v.codigo, 60, false);
      const [t] = (await destacados().expect(200)).body as Destacado[];
      expect(t).toMatchObject({
        costoDesde: 210000,
        promocion: 25,
        precioDesde: 157500,
      });
    });

    it('HU-13 (C2): sin promoción el precio final es el costo base; el redondeo sube el .5', async () => {
      const sin = await crearVuelo(ds, {
        costoEconomica: 210000,
        costoPrimera: 480000,
        costoEconomica: 210000,
      });
      const redondeo = await crearVuelo(ds, {
        salida: dentroDe(4 * DIA),
        costoEconomica: 1000010,
        costoPrimera: 2000020,
      });
      await crearPromocion(ds, redondeo.codigo, 15);
      const r = (await destacados().expect(200)).body as Destacado[];
      const por = new Map(r.map((t) => [t.codigo, t]));
      expect(por.get(sin.codigo)).toMatchObject({
        promocion: null,
        precioDesde: 210000,
      });
      expect(por.get(redondeo.codigo)).toMatchObject({
        promocion: 15,
        precioDesde: 850009,
      });
    });

    it('HU-13 (criterio 7): un vuelo cancelado o con la salida pasada no aparece aunque tenga la promoción marcada', async () => {
      const cancelado = await crearVuelo(ds, {
        salida: dentroDe(3 * DIA),
        estado: EstadoVuelo.CANCELADO,
      });
      const pasado = await crearVuelo(ds, { salida: dentroDe(-HORA) });
      await crearPromocion(ds, cancelado.codigo, 30);
      await crearPromocion(ds, pasado.codigo, 30);
      expect(codigos(await destacados().expect(200))).toEqual([]);
    });

    it('B5.7: sin vuelos visibles devuelve una lista vacía', async () => {
      const r = await destacados().expect(200);
      expect(r.body).toEqual([]);
    });
  });

  describe('GET /api/vuelos/:codigo', () => {
    const ficha = (codigo: number | string) =>
      http().get(`/api/vuelos/${codigo}`);

    it('B6.1: un PROGRAMADO visible trae estado, ruta, horas con zona, duración, precios y cupos por clase', async () => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Miami',
        salida: dentroDe(3 * DIA),
        costoEconomica: 1290000,
        costoPrimera: 3100000,
        imagen: CLAVE,
      });
      const r = await ficha(v.codigo).expect(200);
      const f = r.body as Ficha;
      expect(f).toMatchObject({
        codigo: v.codigo,
        estado: 'PROGRAMADO',
        tipo: 'INTERNACIONAL',
        origen: 'Bogotá',
        destino: 'Miami',
        duracionMinutos: v.duracionMinutos,
        visible: true,
        agotado: false,
        clases: {
          ECONOMICA: { costo: 1290000, precio: 1290000, cupos: 200 },
          PRIMERA: { costo: 3100000, precio: 3100000, cupos: 50 },
        },
        promocion: null,
      });
      expect(f.salida).toMatchObject({ ciudad: 'Bogotá', zona: 'UTC-5' });
      expect(f.llegada.ciudad).toBe('Miami');
      expect(f.llegada.instante).toBe(v.llegada.toISOString());
      expect(f.imagenUrl).toContain('/archivos/vuelos/');
    });

    it('HU-13 (C2): la ficha con promoción trae el porcentaje y, por clase, costo base y precio final', async () => {
      const v = await crearVuelo(ds, {
        salida: dentroDe(3 * DIA),
        costoEconomica: 210000,
        costoPrimera: 480000,
      });
      await crearPromocion(ds, v.codigo, 10);
      await crearPromocion(ds, v.codigo, 25);
      const f = (await ficha(v.codigo).expect(200)).body as Ficha;
      expect(f.promocion).toBe(25);
      expect(f.clases).toMatchObject({
        ECONOMICA: { costo: 210000, precio: 157500 },
        PRIMERA: { costo: 480000, precio: 360000 },
      });
    });

    it('HU-13 (C2): 205.001 con 15 % cuesta 174.251; sin promoción el precio es el costo', async () => {
      const con = await crearVuelo(ds, {
        salida: dentroDe(3 * DIA),
        costoEconomica: 205001,
        costoPrimera: 1000010,
      });
      await crearPromocion(ds, con.codigo, 15);
      const sin = await crearVuelo(ds, { salida: dentroDe(4 * DIA) });
      const a = (await ficha(con.codigo).expect(200)).body as Ficha;
      expect(a.clases).toMatchObject({
        ECONOMICA: { precio: 174251 },
        PRIMERA: { precio: 850009 },
      });
      const b = (await ficha(sin.codigo).expect(200)).body as Ficha;
      expect(b.promocion).toBeNull();
      expect(b.clases).toMatchObject({
        ECONOMICA: { costo: 100000, precio: 100000 },
        PRIMERA: { costo: 200000, precio: 200000 },
      });
    });

    it('HU-13: una promoción desactivada no cambia el precio', async () => {
      const v = await crearVuelo(ds, { salida: dentroDe(3 * DIA) });
      await crearPromocion(ds, v.codigo, 40, false);
      const f = (await ficha(v.codigo).expect(200)).body as Ficha;
      expect(f.promocion).toBeNull();
      expect(f.clases?.ECONOMICA.precio).toBe(100000);
    });

    it('HU-13 (criterio 7): CANCELADO, REALIZADO y PROGRAMADO con salida pasada, aunque tengan promoción marcada, no traen precios ni promoción', async () => {
      const casos = [
        await crearVuelo(ds, {
          salida: dentroDe(3 * DIA),
          estado: EstadoVuelo.CANCELADO,
        }),
        await crearVuelo(ds, {
          salida: dentroDe(-DIA),
          estado: EstadoVuelo.REALIZADO,
        }),
        await crearVuelo(ds, { salida: dentroDe(-HORA) }),
      ];
      for (const { codigo } of casos) {
        await crearPromocion(ds, codigo, 30);
        const r = await ficha(codigo).expect(200);
        const f = r.body as Ficha;
        expect(f.promocion).toBeNull();
        expect(f.clases).toBeNull();
        expect(JSON.stringify(r.body)).not.toMatch(/costo|cupos|precio/i);
      }
    });

    it('HU-13: dentro del cierre de U2 la ficha sigue mostrando el precio con promoción', async () => {
      const v = await crearVuelo(ds, {
        salida: dentroDe(30 * MIN),
        costoEconomica: 200000,
      });
      await crearPromocion(ds, v.codigo, 50);
      const f = (await ficha(v.codigo).expect(200)).body as Ficha;
      expect(f).toMatchObject({ visible: false, promocion: 50 });
      expect(f.clases?.ECONOMICA.precio).toBe(100000);
    });

    it('B6.2: con las dos clases en 0 marca agotado y cupos 0', async () => {
      const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      await vender(v.codigo, Clase.PRIMERA, 25);
      await vender(v.codigo, Clase.ECONOMICA, 125);
      const f = (await ficha(v.codigo).expect(200)).body as Ficha;
      expect(f.agotado).toBe(true);
      expect(f.clases?.ECONOMICA.cupos).toBe(0);
      expect(f.clases?.PRIMERA.cupos).toBe(0);
    }, 60_000);

    it('B6.3: un CANCELADO no trae costos ni cupos', async () => {
      const v = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        estado: EstadoVuelo.CANCELADO,
      });
      const r = await ficha(v.codigo).expect(200);
      const f = r.body as Ficha;
      expect(f.estado).toBe('CANCELADO');
      expect(f.clases).toBeNull();
      expect(f.visible).toBe(false);
      expect(JSON.stringify(r.body)).not.toMatch(/costo|cupos/i);
    });

    it('B6.4: un REALIZADO y un PROGRAMADO con salida pasada salen como REALIZADO, sin costos ni cupos', async () => {
      const realizado = await crearVuelo(ds, {
        salida: dentroDe(-2 * DIA),
        estado: EstadoVuelo.REALIZADO,
      });
      const vencido = await crearVuelo(ds, { salida: dentroDe(-HORA) });
      for (const v of [realizado, vencido]) {
        const r = await ficha(v.codigo).expect(200);
        const f = r.body as Ficha;
        expect(f.estado).toBe('REALIZADO');
        expect(f.clases).toBeNull();
        expect(f.visible).toBe(false);
        expect(JSON.stringify(r.body)).not.toMatch(/costo|cupos/i);
      }
    });

    it('B6.5: un PROGRAMADO dentro del cierre sigue PROGRAMADO, no visible, con sus clases', async () => {
      const v = await crearVuelo(ds, { salida: dentroDe(30 * MIN) });
      const f = (await ficha(v.codigo).expect(200)).body as Ficha;
      expect(f.estado).toBe('PROGRAMADO');
      expect(f.visible).toBe(false);
      expect(f.clases?.ECONOMICA.cupos).toBe(125);
    });

    it('B6.6: un código inexistente o no numérico da 404 NO_ENCONTRADO', async () => {
      for (const codigo of ['999999', 'abc', '12x', '1234567890', '0']) {
        const r = await ficha(codigo).expect(404);
        expect((r.body as CuerpoError).codigo).toBe('NO_ENCONTRADO');
        expect((r.body as CuerpoError).mensaje).toBe(
          'No encontramos ese vuelo.',
        );
      }
    });

    it('B6.7: no incluye datos internos y trae la URL de la imagen', async () => {
      const v = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        imagen: CLAVE,
      });
      const r = await ficha(v.codigo).expect(200);
      expect(Object.keys(r.body as object).sort()).toEqual(
        [
          'agotado',
          'clases',
          'codigo',
          'destino',
          'duracionMinutos',
          'estado',
          'imagenUrl',
          'llegada',
          'origen',
          'promocion',
          'salida',
          'tipo',
          'visible',
        ].sort(),
      );
      expect(JSON.stringify(r.body)).not.toContain('"imagen"');
      expect(JSON.stringify(r.body)).not.toContain('version');
      expect((r.body as Ficha).imagenUrl).toMatch(
        /^http.*\/archivos\/vuelos\/.+\.png$/,
      );
    });

    it('la ficha es pública para cualquier rol', async () => {
      const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const cliente = await crearCuenta(ds);
      await ficha(v.codigo)
        .set('Authorization', `Bearer ${firmarToken(cliente.id)}`)
        .expect(200);
    });
  });
});
