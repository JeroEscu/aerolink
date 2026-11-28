import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { contenidoNoticiaCancelacion } from '../src/noticias/plantillas-noticia';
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
  codigoVuelo: number;
  tipoVuelo: string;
  origen: string;
  destino: string;
  salida: {
    instante: string;
    fecha: string;
    hora: string;
    ciudad: string;
    zona: string;
  };
  fechaPublicacion: string;
  imagenUrl: string;
  precio: {
    costo: string;
    precioFinal: string;
    porcentaje: number | null;
  } | null;
  motivo: string | null;
}

interface Pagina {
  elementos: Noticia[];
  total: number;
  pagina: number;
  tamano: number;
}

interface Ficha {
  promocion: number | null;
  clases: { ECONOMICA: { costo: number; precio: number } };
}

const HORA = 3_600_000;
const DIA = 24 * HORA;
const dentroDe = (ms: number) => new Date(Date.now() + ms);

describe('Noticias (e2e, CU-28, HU-25)', () => {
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

  /** Vuelo CANCELADO con su aviso de CANCELACION publicado hace `horas`. */
  async function avisoDeHace(horas: number, motivo = 'Tormenta en la ruta') {
    const v = await crearVuelo(ds, {
      salida: dentroDe(5 * DIA),
      estado: EstadoVuelo.CANCELADO,
    });
    await crearNoticia(ds, {
      codigoVuelo: v.codigo,
      tipo: 'CANCELACION',
      contenido: contenidoNoticiaCancelacion(
        'Pereira',
        'Bogotá',
        {
          instante: '',
          fecha: '01/12/2026',
          hora: '10:00',
          ciudad: 'Pereira',
          zona: 'UTC-5',
        },
        motivo,
      ),
      fecha: dentroDe(-horas * HORA),
    });
    return v;
  }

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

  it('criterio 1: con 12 vigentes la página 1 trae las 10 más recientes y la 2 las otras 2', async () => {
    const creados: number[] = [];
    for (let i = 0; i < 12; i++) {
      const v = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        imagen:
          i === 11 ? 'vuelos/0123abcd-0123-0123-0123-0123456789ab.png' : null,
      });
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
    expect(Object.keys(p1.elementos[0]).sort()).toEqual(
      [
        'codigoVuelo',
        'destino',
        'fechaPublicacion',
        'id',
        'imagenUrl',
        'motivo',
        'origen',
        'precio',
        'salida',
        'tipo',
        'tipoVuelo',
        'titulo',
      ].sort(),
    );
    const r2 = await noticias({ pagina: '2' }).expect(200);
    expect(codigos(r2)).toEqual([creados[1], creados[0]]);
  });

  it('criterio 1: página fuera de rango da elementos vacíos con el total real', async () => {
    const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
    await crearNoticia(ds, { codigoVuelo: v.codigo });
    const r = await noticias({ pagina: '99' }).expect(200);
    expect(r.body).toEqual({ elementos: [], total: 1, pagina: 99, tamano: 10 });
  });

  it('criterio 1: sin noticias vigentes devuelve la página vacía', async () => {
    const r = await noticias().expect(200);
    expect(r.body).toEqual({ elementos: [], total: 0, pagina: 1, tamano: 10 });
  });

  describe('criterio 2: vigencia', () => {
    it('VUELO de un CANCELADO o vencido y PROMOCION desactivada o de un CANCELADO no se listan; la VUELO de un PROGRAMADO dentro del cierre de U2 sí', async () => {
      const programado = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const cancelado = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        estado: EstadoVuelo.CANCELADO,
      });
      const vencido = await crearVuelo(ds, { salida: dentroDe(-HORA) });
      const cierre = await crearVuelo(ds, { salida: dentroDe(30 * 60_000) });
      const desactivada = await crearVuelo(ds, { salida: dentroDe(3 * DIA) });
      const promoCancelado = await crearVuelo(ds, {
        salida: dentroDe(4 * DIA),
        estado: EstadoVuelo.CANCELADO,
      });
      const activa = await crearVuelo(ds, { salida: dentroDe(3 * DIA) });
      for (const v of [programado, cancelado, vencido, cierre]) {
        await crearNoticia(ds, { codigoVuelo: v.codigo });
      }
      await crearNoticia(ds, {
        codigoVuelo: desactivada.codigo,
        tipo: 'PROMOCION',
        idPromocion: await crearPromocion(ds, desactivada.codigo, 20, false),
      });
      await crearNoticia(ds, {
        codigoVuelo: promoCancelado.codigo,
        tipo: 'PROMOCION',
        idPromocion: await crearPromocion(ds, promoCancelado.codigo, 20, true),
      });
      await crearNoticia(ds, {
        codigoVuelo: activa.codigo,
        tipo: 'PROMOCION',
        idPromocion: await crearPromocion(ds, activa.codigo, 20, true),
        fecha: dentroDe(-3 * HORA),
      });
      const r = await noticias().expect(200);
      expect(codigos(r).sort()).toEqual(
        [programado.codigo, cierre.codigo, activa.codigo].sort(),
      );
    });

    it('el aviso de hace 29 días se lista, el de hace 31 no, y las filas siguen en la tabla', async () => {
      const dentro = await avisoDeHace(29 * 24);
      await avisoDeHace(31 * 24);
      expect(codigos(await noticias().expect(200))).toEqual([dentro.codigo]);
      const filas: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM noticia WHERE tipo = 'CANCELACION'`,
      );
      expect(Number(filas[0].n)).toBe(2);
    });

    it('el corte es el instante exacto de 720 h', async () => {
      const casi = await avisoDeHace(719);
      await avisoDeHace(721);
      expect(codigos(await noticias().expect(200))).toEqual([casi.codigo]);
    });
  });

  describe('criterio 3: filtro por tipo', () => {
    async function sembrar() {
      const vuelo = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      const promo = await crearVuelo(ds, { salida: dentroDe(3 * DIA) });
      await crearNoticia(ds, {
        codigoVuelo: vuelo.codigo,
        fecha: dentroDe(-3 * HORA),
      });
      await crearNoticia(ds, {
        codigoVuelo: promo.codigo,
        tipo: 'PROMOCION',
        idPromocion: await crearPromocion(ds, promo.codigo, 20),
        fecha: dentroDe(-2 * HORA),
      });
      const aviso = await avisoDeHace(1);
      return { vuelo, promo, aviso };
    }

    it.each([
      ['VUELO', 'vuelo'],
      ['PROMOCION', 'promo'],
      ['CANCELACION', 'aviso'],
    ] as const)(
      'tipo=%s solo trae ese tipo, con su total',
      async (tipo, clave) => {
        const s = await sembrar();
        const r = await noticias({ tipo }).expect(200);
        const p = r.body as Pagina;
        expect(p.total).toBe(1);
        expect(p.elementos.map((n) => n.tipo)).toEqual([tipo]);
        expect(codigos(r)).toEqual([s[clave].codigo]);
      },
    );

    it('sin tipo trae los tres y el total de todos', async () => {
      await sembrar();
      const p = (await noticias().expect(200)).body as Pagina;
      expect(p.total).toBe(3);
      expect(p.elementos.map((n) => n.tipo)).toEqual([
        'CANCELACION',
        'PROMOCION',
        'VUELO',
      ]);
    });

    it('el total y la paginación se calculan sobre el tipo elegido', async () => {
      for (let i = 0; i < 11; i++) {
        const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
        await crearNoticia(ds, { codigoVuelo: v.codigo });
      }
      const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      await crearNoticia(ds, {
        codigoVuelo: v.codigo,
        tipo: 'PROMOCION',
        idPromocion: await crearPromocion(ds, v.codigo, 10),
      });
      const r2 = await noticias({ tipo: 'VUELO', pagina: '2' }).expect(200);
      expect(r2.body).toMatchObject({ total: 11, pagina: 2 });
      expect((r2.body as Pagina).elementos).toHaveLength(1);
    });
  });

  describe('criterio 4: tarjeta de vuelo y de promoción', () => {
    it('VUELO sin promoción: ruta, tipo, salida con zona y precio sin descuento', async () => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Miami',
        salida: dentroDe(2 * DIA),
        costoEconomica: 1_200_000,
        costoPrimera: 2_000_000,
      });
      await crearNoticia(ds, {
        codigoVuelo: v.codigo,
        fecha: new Date('2026-11-21T04:45:00Z'),
      });
      const [n] = ((await noticias().expect(200)).body as Pagina).elementos;
      expect(n).toMatchObject({
        tipo: 'VUELO',
        titulo: 'Nuevo vuelo Bogotá → Miami',
        codigoVuelo: v.codigo,
        tipoVuelo: 'INTERNACIONAL',
        origen: 'Bogotá',
        destino: 'Miami',
        fechaPublicacion: '20/11/2026 23:45',
        precio: { costo: '1200000', precioFinal: '1200000', porcentaje: null },
        motivo: null,
      });
      expect(n.salida).toMatchObject({
        instante: v.salida.toISOString(),
        ciudad: 'Bogotá',
        zona: 'UTC-5',
      });
      expect(n.salida.hora).toMatch(/^\d{2}:\d{2}$/);
    });

    it('con promociones de 10 y 20 las tres noticias muestran 20 y el precio de la ficha', async () => {
      const v = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        costoEconomica: 333_333,
        costoPrimera: 700_000,
      });
      await crearNoticia(ds, {
        codigoVuelo: v.codigo,
        fecha: dentroDe(-3 * HORA),
      });
      for (const [pct, horas] of [
        [10, 2],
        [20, 1],
      ]) {
        await crearNoticia(ds, {
          codigoVuelo: v.codigo,
          tipo: 'PROMOCION',
          idPromocion: await crearPromocion(ds, v.codigo, pct),
          fecha: dentroDe(-horas * HORA),
        });
      }
      const ficha = (
        await request(app.getHttpServer())
          .get(`/api/vuelos/${v.codigo}`)
          .expect(200)
      ).body as Ficha;
      expect(ficha.promocion).toBe(20);
      const elementos = ((await noticias().expect(200)).body as Pagina)
        .elementos;
      expect(elementos).toHaveLength(3);
      for (const n of elementos) {
        expect(n.precio).toEqual({
          costo: '333333',
          precioFinal: String(ficha.clases.ECONOMICA.precio),
          porcentaje: 20,
        });
      }
      // P3: 333333 * 0,8 = 266666,4 se redondea al peso.
      expect(elementos[0].precio?.precioFinal).toBe('266666');
    });

    it('una promoción desactivada no cambia el precio', async () => {
      const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      await crearNoticia(ds, { codigoVuelo: v.codigo });
      await crearPromocion(ds, v.codigo, 50, false);
      const [n] = ((await noticias().expect(200)).body as Pagina).elementos;
      expect(n.precio?.porcentaje).toBeNull();
    });
  });

  describe('criterio 5: tarjeta de aviso', () => {
    it('trae el motivo publicado, sin precio y con el título de la cancelación', async () => {
      const v = await avisoDeHace(2, 'Cierre del aeropuerto por tormenta');
      const [n] = ((await noticias().expect(200)).body as Pagina).elementos;
      expect(n).toMatchObject({
        tipo: 'CANCELACION',
        codigoVuelo: v.codigo,
        titulo: `Vuelo ${v.codigo} cancelado por fuerza mayor`,
        precio: null,
        motivo: 'Cierre del aeropuerto por tormenta',
      });
    });

    it('un contenido sin motivo da motivo null', async () => {
      const v = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        estado: EstadoVuelo.CANCELADO,
      });
      await crearNoticia(ds, {
        codigoVuelo: v.codigo,
        tipo: 'CANCELACION',
        contenido: 'Pereira → Bogotá',
      });
      const [n] = ((await noticias().expect(200)).body as Pagina).elementos;
      expect(n.motivo).toBeNull();
    });
  });

  it('criterio 7: visitante, cliente, administrador y root reciben lo mismo', async () => {
    const v = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
    await crearNoticia(ds, { codigoVuelo: v.codigo });
    await avisoDeHace(1);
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

  describe('criterio 8: entrada inválida', () => {
    it.each(['OTRO', "VUELO'--", 'vuelo', "' OR 1=1 --", ''])(
      'tipo «%s» da 400 con el formato único',
      async (tipo) => {
        const r = await noticias({ tipo }).expect(400);
        const cuerpo = r.body as CuerpoError;
        expect(cuerpo.codigo).toBe('VALIDACION');
        expect(JSON.stringify(cuerpo)).toContain(
          'El tipo de noticia debe ser VUELO, PROMOCION o CANCELACION.',
        );
      },
    );

    it('un tipo repetido da 400', async () => {
      await request(app.getHttpServer())
        .get('/api/noticias?tipo=VUELO&tipo=PROMOCION')
        .expect(400);
    });

    it('una página no válida da 400 con el formato único', async () => {
      for (const pagina of ['0', 'x', '-1']) {
        const r = await noticias({ pagina }).expect(400);
        expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
      }
    });

    it('un parámetro no declarado da 400', async () => {
      await noticias({ orden: 'asc' }).expect(400);
    });
  });
});
