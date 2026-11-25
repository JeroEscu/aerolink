import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearNoticia,
  crearPromocion,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

interface Noticia {
  id: string;
  tipo: string;
  titulo: string;
  contenido: string;
  fechaPublicacion: string;
  codigoVuelo: number;
  imagenUrl: string;
  porcentaje: number | null;
}

interface Pagina {
  elementos: Noticia[];
  total: number;
  pagina: number;
  tamano: number;
}

const HORA = 3_600_000;
const DIA = 24 * HORA;
const dentroDe = (ms: number) => new Date(Date.now() + ms);

describe('Noticias (e2e, CU-28)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  const noticias = (consulta: Record<string, string> = {}) =>
    request(app.getHttpServer()).get('/api/noticias').query(consulta);
  const codigos = (r: { body: unknown }) =>
    (r.body as Pagina).elementos.map((n) => n.codigoVuelo);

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

  it('E4: la noticia usa la imagen de la ciudad destino o la genérica', async () => {
    const medellin = await crearVuelo(ds, {
      salida: dentroDe(2 * DIA),
      destino: 'Medellín',
    });
    const barranquilla = await crearVuelo(ds, {
      salida: dentroDe(2 * DIA),
      destino: 'Barranquilla',
    });
    await crearNoticia(ds, { codigoVuelo: medellin.codigo });
    await crearNoticia(ds, { codigoVuelo: barranquilla.codigo });
    const r = await noticias().expect(200);
    const url = new Map(
      (r.body as Pagina).elementos.map((n) => [n.codigoVuelo, n.imagenUrl]),
    );
    expect(url.get(medellin.codigo)).toMatch(
      /\/predeterminadas\/ciudades\/medellin\.png$/,
    );
    expect(url.get(barranquilla.codigo)).toMatch(
      /\/predeterminadas\/vuelo1\.jpg$/,
    );
  });

  it('B7.1: con 12 vigentes la página 1 trae las 10 más recientes y la 2 las otras 2', async () => {
    const creados: number[] = [];
    for (let i = 0; i < 12; i++) {
      const v = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        imagen:
          i === 11 ? 'vuelos/0123abcd-0123-0123-0123-0123456789ab.png' : null,
      });
      // La noticia más reciente es la del último vuelo.
      await crearNoticia(ds, {
        codigoVuelo: v.codigo,
        fecha: new Date(Date.UTC(2026, 0, 1, 12, i)),
      });
      creados.push(v.codigo);
    }
    const r1 = await noticias().expect(200);
    const p1 = r1.body as Pagina;
    expect(p1).toMatchObject({ total: 12, pagina: 1, tamano: 10 });
    expect(codigos(r1)).toEqual([...creados].reverse().slice(0, 10));
    expect(p1.elementos[0].imagenUrl).toMatch(
      /\/archivos\/vuelos\/0123abcd-0123-0123-0123-0123456789ab\.png$/,
    );
    expect(p1.elementos[1].imagenUrl).toMatch(
      /\/predeterminadas\/ciudades\/bogota\.png$/,
    );
    expect(Object.keys(p1.elementos[0]).sort()).toEqual(
      [
        'codigoVuelo',
        'contenido',
        'fechaPublicacion',
        'id',
        'imagenUrl',
        'porcentaje',
        'tipo',
        'titulo',
      ].sort(),
    );
    const r2 = await noticias({ pagina: '2' }).expect(200);
    expect(codigos(r2)).toEqual([creados[1], creados[0]]);
  });

  it('B7.2: solo aparece la noticia VUELO del vuelo PROGRAMADO, no la del CANCELADO ni la del vencido', async () => {
    const programado = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
    const cancelado = await crearVuelo(ds, {
      salida: dentroDe(2 * DIA),
      estado: EstadoVuelo.CANCELADO,
    });
    const vencido = await crearVuelo(ds, { salida: dentroDe(-HORA) });
    for (const v of [programado, cancelado, vencido]) {
      await crearNoticia(ds, { codigoVuelo: v.codigo });
    }
    expect(codigos(await noticias().expect(200))).toEqual([programado.codigo]);
  });

  it('B7.2: una noticia VUELO de un PROGRAMADO dentro del cierre de U2 sigue vigente', async () => {
    const v = await crearVuelo(ds, { salida: dentroDe(30 * 60_000) });
    await crearNoticia(ds, { codigoVuelo: v.codigo });
    expect(codigos(await noticias().expect(200))).toEqual([v.codigo]);
  });

  it('B7.3: PROMOCION vigente y CANCELACION aparecen; PROMOCION con promoción desactivada o vuelo CANCELADO, no', async () => {
    const activa = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
    const desactivada = await crearVuelo(ds, { salida: dentroDe(3 * DIA) });
    const cancelado = await crearVuelo(ds, {
      salida: dentroDe(4 * DIA),
      estado: EstadoVuelo.CANCELADO,
    });
    const conCancelacion = await crearVuelo(ds, {
      salida: dentroDe(5 * DIA),
      estado: EstadoVuelo.CANCELADO,
    });
    await crearNoticia(ds, {
      codigoVuelo: activa.codigo,
      tipo: 'PROMOCION',
      idPromocion: await crearPromocion(ds, activa.codigo, 20, true),
      fecha: dentroDe(-3 * HORA),
    });
    await crearNoticia(ds, {
      codigoVuelo: desactivada.codigo,
      tipo: 'PROMOCION',
      idPromocion: await crearPromocion(ds, desactivada.codigo, 20, false),
    });
    await crearNoticia(ds, {
      codigoVuelo: cancelado.codigo,
      tipo: 'PROMOCION',
      idPromocion: await crearPromocion(ds, cancelado.codigo, 20, true),
    });
    await crearNoticia(ds, {
      codigoVuelo: conCancelacion.codigo,
      tipo: 'CANCELACION',
      fecha: dentroDe(-HORA),
    });
    expect(codigos(await noticias().expect(200))).toEqual([
      conCancelacion.codigo,
      activa.codigo,
    ]);
  });

  it('B7.4: cualquier rol o un visitante recibe lo mismo, sin sesión', async () => {
    const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
    await crearNoticia(ds, { codigoVuelo: v.codigo });
    const esperado: unknown = (await noticias().expect(200)).body;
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
      const r = await noticias()
        .set('Authorization', `Bearer ${firmarToken(c.id)}`)
        .expect(200);
      expect(r.body).toEqual(esperado);
    }
  });

  it('B7.5: la publicación va en hora de Colombia y el contenido conserva la salida con zona', async () => {
    const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
    await crearNoticia(ds, {
      codigoVuelo: v.codigo,
      contenido:
        'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5\nDesde $205.000',
      fecha: new Date('2026-11-21T04:45:00Z'),
    });
    const r = await noticias().expect(200);
    const [n] = (r.body as Pagina).elementos;
    expect(n.fechaPublicacion).toBe('20/11/2026 23:45');
    expect(n.contenido).toBe(
      'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5\nDesde $205.000',
    );
  });

  it('HU-13: PROMOCION trae el porcentaje de su promoción; VUELO y CANCELACION, null', async () => {
    const vuelo = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
    const conPromocion = await crearVuelo(ds, { salida: dentroDe(3 * DIA) });
    const cancelado = await crearVuelo(ds, {
      salida: dentroDe(4 * DIA),
      estado: EstadoVuelo.CANCELADO,
    });
    await crearNoticia(ds, {
      codigoVuelo: vuelo.codigo,
      fecha: dentroDe(-3 * HORA),
    });
    await crearNoticia(ds, {
      codigoVuelo: conPromocion.codigo,
      tipo: 'PROMOCION',
      idPromocion: await crearPromocion(ds, conPromocion.codigo, 35),
      fecha: dentroDe(-2 * HORA),
    });
    await crearNoticia(ds, {
      codigoVuelo: cancelado.codigo,
      tipo: 'CANCELACION',
      fecha: dentroDe(-HORA),
    });
    const r = await noticias().expect(200);
    const porcentajes = Object.fromEntries(
      (r.body as Pagina).elementos.map((n) => [n.tipo, n.porcentaje]),
    );
    expect(porcentajes).toEqual({
      CANCELACION: null,
      PROMOCION: 35,
      VUELO: null,
    });
  });

  it('B7.6: sin noticias vigentes devuelve la página vacía', async () => {
    const r = await noticias().expect(200);
    expect(r.body).toEqual({ elementos: [], total: 0, pagina: 1, tamano: 10 });
  });

  it('una página no válida da 400 con el formato único', async () => {
    for (const pagina of ['0', 'x', '-1']) {
      const r = await noticias({ pagina }).expect(400);
      expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
    }
  });
});
