import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { HORIZONTE_MAXIMO_DIAS } from '../src/vuelos/constantes-vuelos';
import { hoyEnColombia } from '../src/common/validaciones/fecha-nacimiento';
import { aInstante } from '../src/vuelos/dominio/hora-vuelo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  ciudadPorNombre,
  crearCliente,
  crearPromocion,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

interface Resultado {
  codigo: number;
  tipo: string;
  origen: string;
  destino: string;
  salida: { fecha: string; hora: string; zona: string };
  llegada: { fecha: string; hora: string };
  duracionMinutos: number;
  imagenUrl: string;
  promocion: number | null;
  clases: {
    ECONOMICA: { costo: number; precio: number; cupos: number };
    PRIMERA: { costo: number; precio: number; cupos: number };
  };
}

interface Pagina {
  elementos: Resultado[];
  total: number;
  pagina: number;
  tamano: number;
}

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const dentroDe = (ms: number) => new Date(Date.now() + ms);

/** Fecha AAAA-MM-DD de hoy en Colombia más `dias`. */
function fechaRelativa(dias: number): string {
  const [a, m, d] = hoyEnColombia().split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

describe('Búsqueda de vuelos (e2e, HU-14)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  const buscar = (consulta: Record<string, string | number> = {}) =>
    request(app.getHttpServer()).get('/api/vuelos').query(consulta);
  const codigos = (r: { body: unknown }) =>
    (r.body as Pagina).elementos.map((e) => e.codigo);
  const filasBusqueda = (idCliente?: string) =>
    ds.query<{ id_cliente: string; criterios: Record<string, unknown> }[]>(
      `SELECT id_cliente, criterios FROM busqueda
       ${idCliente ? 'WHERE id_cliente = $1' : ''} ORDER BY fecha_hora, id_busqueda`,
      idCliente ? [idCliente] : [],
    );
  /** Cambia la duración y mantiene coherente la llegada (CHECK `ck_vuelo_llegada`). */
  const ajustarDuracion = (codigo: number, minutos: number) =>
    ds.query(
      `UPDATE vuelo SET duracion_minutos = $2::int,
                        llegada = salida + $2::int * interval '1 minute'
       WHERE codigo_vuelo = $1`,
      [codigo, minutos],
    );
  const vender = async (codigoVuelo: number, clase: Clase, cantidad: number) =>
    crearReserva(ds, {
      codigoVuelo,
      idCliente: await crearCliente(ds),
      estado: EstadoReserva.PAGADA,
      tiquetes: Array.from({ length: cantidad }, () => ({ clase })),
    });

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

  afterEach(() => jest.restoreAllMocks());

  describe('B1. API de búsqueda', () => {
    it('B1.1: sin criterios solo salen los PROGRAMADO visibles, por salida y de 10 en 10 con el total', async () => {
      const visibles: number[] = [];
      for (let i = 0; i < 12; i++) {
        visibles.push(
          (await crearVuelo(ds, { salida: dentroDe((12 - i) * DIA) })).codigo,
        );
      }
      await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        estado: EstadoVuelo.CANCELADO,
      });
      await crearVuelo(ds, {
        salida: dentroDe(-2 * DIA),
        estado: EstadoVuelo.REALIZADO,
      });
      await crearVuelo(ds, { salida: dentroDe(-HORA) }); // PROGRAMADO con salida pasada
      await crearVuelo(ds, { salida: dentroDe(59 * MIN) }); // nacional dentro del cierre de 1 h
      await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Londres',
        salida: dentroDe(3 * HORA - MIN), // internacional dentro del cierre de 3 h
      });
      const esperados = [...visibles].reverse(); // el de menor código sale más tarde

      const p1 = await buscar().expect(200);
      const cuerpo1 = p1.body as Pagina;
      expect(codigos(p1)).toEqual(esperados.slice(0, 10));
      expect(cuerpo1).toMatchObject({ total: 12, pagina: 1, tamano: 10 });

      const p2 = await buscar({ pagina: 2 }).expect(200);
      expect(codigos(p2)).toEqual(esperados.slice(10));
      expect((p2.body as Pagina).total).toBe(12);

      const p3 = await buscar({ pagina: 3 }).expect(200);
      expect((p3.body as Pagina).elementos).toEqual([]);

      const corta = await buscar({ tamano: 5, pagina: 3 }).expect(200);
      expect(codigos(corta)).toEqual(esperados.slice(10));
    });

    it('B1.1: justo pasado el cierre aparece (nacional a 61 min, internacional a 3 h 1 min)', async () => {
      const nacional = await crearVuelo(ds, { salida: dentroDe(61 * MIN) });
      const internacional = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Londres',
        salida: dentroDe(3 * HORA + MIN),
      });
      const r = await buscar().expect(200);
      expect(codigos(r)).toEqual([nacional.codigo, internacional.codigo]);
    });

    it('B1.1: la respuesta trae los datos de U3 y nada de más (sin agotado, version ni clave de imagen)', async () => {
      const v = await crearVuelo(ds, {
        costoEconomica: 185000,
        costoPrimera: 410000,
        imagen: 'vuelos/0123abcd-0123-0123-0123-0123456789ab.png',
      });
      await crearPromocion(ds, v.codigo, 15);
      const r = await buscar().expect(200);
      const [e] = (r.body as Pagina).elementos;
      expect(Object.keys(e).sort()).toEqual(
        [
          'clases',
          'codigo',
          'destino',
          'duracionMinutos',
          'imagenUrl',
          'llegada',
          'origen',
          'promocion',
          'salida',
          'tipo',
        ].sort(),
      );
      expect(e).toMatchObject({
        codigo: v.codigo,
        tipo: 'NACIONAL',
        origen: 'Pereira',
        destino: 'Bogotá',
        duracionMinutos: v.duracionMinutos,
        promocion: 15,
        clases: {
          ECONOMICA: { costo: 185000, precio: 157250, cupos: 125 },
          PRIMERA: { costo: 410000, precio: 348500, cupos: 25 },
        },
      });
      expect(e.salida.zona).toBe('UTC-5');
      expect(e.imagenUrl).toContain('0123abcd-0123-0123-0123-0123456789ab.png');
    });

    it('E4: sin imagen propia usa la de la ciudad destino y, si no tiene, la genérica', async () => {
      const medellin = await crearVuelo(ds, { destino: 'Medellín' });
      const barranquilla = await crearVuelo(ds, { destino: 'Barranquilla' });
      const r = await buscar().expect(200);
      const url = new Map(
        (r.body as Pagina).elementos.map((v) => [v.codigo, v.imagenUrl]),
      );
      expect(url.get(medellin.codigo)).toMatch(
        /\/predeterminadas\/ciudades\/medellin\.png$/,
      );
      expect(url.get(barranquilla.codigo)).toMatch(
        /\/predeterminadas\/vuelo1\.jpg$/,
      );
    });

    it('B1.2: los criterios se combinan y solo salen los vuelos que cumplen todos', async () => {
      const pereira = await ciudadPorNombre(ds, 'Pereira');
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const objetivo = await crearVuelo(ds); // Pereira → Bogotá, nacional
      await crearVuelo(ds, { origen: 'Pereira', destino: 'Medellín' });
      await crearVuelo(ds, { origen: 'Cali', destino: 'Bogotá' });
      await crearVuelo(ds, { origen: 'Pereira', destino: 'Madrid' });
      await crearVuelo(ds, { origen: 'Bogotá', destino: 'Pereira' });

      const ruta = await buscar({
        origen: pereira.id,
        destino: bogota.id,
      }).expect(200);
      expect(codigos(ruta)).toEqual([objetivo.codigo]);

      const completo = await buscar({
        origen: pereira.id,
        destino: bogota.id,
        tipo: 'NACIONAL',
        codigo: objetivo.codigo,
      }).expect(200);
      expect(codigos(completo)).toEqual([objetivo.codigo]);

      const incompatible = await buscar({
        origen: pereira.id,
        destino: bogota.id,
        tipo: 'INTERNACIONAL',
      }).expect(200);
      expect((incompatible.body as Pagina).total).toBe(0);

      const soloTipo = await buscar({ tipo: 'INTERNACIONAL' }).expect(200);
      expect((soloTipo.body as Pagina).elementos.map((e) => e.destino)).toEqual(
        ['Madrid'],
      );

      const otroCodigo = await buscar({
        origen: pereira.id,
        codigo: objetivo.codigo + 1,
      }).expect(200);
      expect((otroCodigo.body as Pagina).total).toBe(1);
      const noCoincide = await buscar({
        destino: bogota.id,
        codigo: objetivo.codigo + 1,
      }).expect(200);
      expect((noCoincide.body as Pagina).total).toBe(0);
    });

    it('B1.2: un código oculto por U2 no aparece y una ciudad inexistente da vacío, no error', async () => {
      const oculto = await crearVuelo(ds, { salida: dentroDe(30 * MIN) });
      const r = await buscar({ codigo: oculto.codigo }).expect(200);
      expect((r.body as Pagina).total).toBe(0);
      const sinCiudad = await buscar({
        origen: '11111111-1111-4111-8111-111111111111',
      }).expect(200);
      expect((sinCiudad.body as Pagina).total).toBe(0);
    });

    it('B1.3: fechas y horas se miden en la hora del origen, no en UTC', async () => {
      // 23:30 en Nueva York: en UTC ya es el día siguiente.
      const d15 = fechaRelativa(30);
      const d14 = fechaRelativa(29);
      const d16 = fechaRelativa(31);
      const d01 = fechaRelativa(15);
      const salida = aInstante(d15, '23:30', 'America/New_York')!;
      expect(salida.toISOString().startsWith(d16)).toBe(true);
      const v = await crearVuelo(ds, {
        origen: 'Nueva York',
        destino: 'Bogotá',
        salida,
      });
      const dia = (extra: Record<string, string>) =>
        buscar({ fechaDesde: d01, ...extra }).then((r) => codigos(r));

      expect(await dia({ fechaHasta: d15 })).toEqual([v.codigo]);
      expect(await dia({ fechaHasta: d14 })).toEqual([]);
      expect(await buscar({ fechaDesde: d16 }).then((r) => codigos(r))).toEqual(
        [],
      );
      expect(await buscar({ fechaDesde: d15 }).then((r) => codigos(r))).toEqual(
        [v.codigo],
      );
      expect(
        await buscar({ horaDesde: '23:30' }).then((r) => codigos(r)),
      ).toEqual([v.codigo]);
      expect(
        await buscar({ horaHasta: '23:29' }).then((r) => codigos(r)),
      ).toEqual([]);
      expect(
        await buscar({ horaDesde: '23:30', horaHasta: '23:30' }).then((r) =>
          codigos(r),
        ),
      ).toEqual([v.codigo]);
      expect(
        await buscar({ horaDesde: '23:31' }).then((r) => codigos(r)),
      ).toEqual([]);
    });

    it('B1.4: el precio máximo se compara con el precio final de la clase pedida o de económica', async () => {
      const v = await crearVuelo(ds, {
        costoEconomica: 200000,
        costoPrimera: 400000,
      });
      await crearPromocion(ds, v.codigo, 10); // económica 180.000, primera 360.000
      const con = (consulta: Record<string, string | number>) =>
        buscar(consulta).then((r) => codigos(r));

      expect(await con({ precioMaximo: 180000 })).toEqual([v.codigo]);
      expect(await con({ precioMaximo: 179999 })).toEqual([]);
      expect(await con({ precioMaximo: 180000, clase: 'ECONOMICA' })).toEqual([
        v.codigo,
      ]);
      expect(await con({ precioMaximo: 180000, clase: 'PRIMERA' })).toEqual([]);
      expect(await con({ precioMaximo: 359999, clase: 'PRIMERA' })).toEqual([]);
      expect(await con({ precioMaximo: 360000, clase: 'PRIMERA' })).toEqual([
        v.codigo,
      ]);
    });

    it('E3: el precio mínimo es inclusivo y se compara con el precio final; solo el mínimo basta', async () => {
      const v = await crearVuelo(ds, {
        costoEconomica: 200000,
        costoPrimera: 400000,
      });
      await crearPromocion(ds, v.codigo, 10); // económica 180.000, primera 360.000
      const con = (consulta: Record<string, string | number>) =>
        buscar(consulta).then((r) => codigos(r));

      expect(await con({ precioMinimo: 180000 })).toEqual([v.codigo]);
      expect(await con({ precioMinimo: 180001 })).toEqual([]);
      expect(await con({ precioMinimo: 200000 })).toEqual([]); // no el precio base
      expect(await con({ precioMinimo: 360000, clase: 'PRIMERA' })).toEqual([
        v.codigo,
      ]);
      expect(await con({ precioMinimo: 360001, clase: 'PRIMERA' })).toEqual([]);
      expect(await con({ precioMinimo: 180000, precioMaximo: 180000 })).toEqual(
        [v.codigo],
      );
    });

    it('E3: mínimo mayor que máximo o fuera de rango responde 400 en precioMinimo', async () => {
      const r = await buscar({
        precioMinimo: 200001,
        precioMaximo: 200000,
      }).expect(400);
      expect((r.body as CuerpoError).errores).toContainEqual({
        campo: 'precioMinimo',
        mensaje: 'El precio mínimo no puede ser mayor que el máximo.',
      });
      for (const valor of ['0', '100000000', '1500.5', 'barato']) {
        const f = await buscar({ precioMinimo: valor }).expect(400);
        expect((f.body as CuerpoError).errores).toContainEqual({
          campo: 'precioMinimo',
          mensaje:
            'El precio mínimo debe ser un número entero de 1 a 99.999.999.',
        });
      }
    });

    it('B1.5: la duración máxima en horas incluye los vuelos de 60 minutos o menos', async () => {
      const corto = await crearVuelo(ds);
      const justo = await crearVuelo(ds);
      const largo = await crearVuelo(ds);
      await ajustarDuracion(corto.codigo, 45);
      await ajustarDuracion(justo.codigo, 60);
      await ajustarDuracion(largo.codigo, 65);
      const r = await buscar({ duracionMaxima: 1 }).expect(200);
      expect(codigos(r).sort()).toEqual([corto.codigo, justo.codigo].sort());
      const todos = await buscar({ duracionMaxima: 2 }).expect(200);
      expect((todos.body as Pagina).total).toBe(3);
    });

    it('B1.6: los vuelos sin cupo para los pasajeros nunca aparecen, y el total cuenta solo los que cumplen', async () => {
      const agotado = await crearVuelo(ds, { salida: dentroDe(2 * DIA) });
      await vender(agotado.codigo, Clase.ECONOMICA, 125);
      await vender(agotado.codigo, Clase.PRIMERA, 25);
      const primeraEnCero = await crearVuelo(ds, { salida: dentroDe(3 * DIA) });
      await vender(primeraEnCero.codigo, Clase.PRIMERA, 25);
      await vender(primeraEnCero.codigo, Clase.ECONOMICA, 123); // quedan 2
      const libre = await crearVuelo(ds, { salida: dentroDe(4 * DIA) });

      const sin = await buscar().expect(200);
      expect(codigos(sin)).toEqual([primeraEnCero.codigo, libre.codigo]);
      expect((sin.body as Pagina).total).toBe(2);
      const [b] = (sin.body as Pagina).elementos;
      expect(b.clases.PRIMERA.cupos).toBe(0);
      expect(b.clases.ECONOMICA.cupos).toBe(2);

      const tres = await buscar({ pasajeros: 3 }).expect(200);
      expect(codigos(tres)).toEqual([libre.codigo]);
      expect((tres.body as Pagina).total).toBe(1);

      const dos = await buscar({ pasajeros: 2 }).expect(200);
      expect(codigos(dos)).toEqual([primeraEnCero.codigo, libre.codigo]);

      const primera = await buscar({ clase: 'PRIMERA', pasajeros: 1 }).expect(
        200,
      );
      expect(codigos(primera)).toEqual([libre.codigo]);

      const economica = await buscar({
        clase: 'ECONOMICA',
        pasajeros: 3,
      }).expect(200);
      expect(codigos(economica)).toEqual([libre.codigo]);
    });

    it('B1.6: una reserva vencida o en carrito no resta cupos, una RESERVADA vigente sí', async () => {
      const v = await crearVuelo(ds);
      const cliente = await crearCliente(ds);
      const reservar = (estado: EstadoReserva, vence: Date | undefined) =>
        crearReserva(ds, {
          codigoVuelo: v.codigo,
          idCliente: cliente,
          estado,
          fechaVencimiento: vence,
          tiquetes: [{ clase: Clase.PRIMERA }, { clase: Clase.PRIMERA }],
        });
      await reservar(EstadoReserva.RESERVADA, dentroDe(HORA));
      await reservar(EstadoReserva.RESERVADA, dentroDe(-HORA));
      await reservar(EstadoReserva.EN_CARRITO, undefined);
      const r = await buscar().expect(200);
      expect((r.body as Pagina).elementos[0].clases.PRIMERA.cupos).toBe(23);
    });

    it('B1.7: el orden por precio usa el precio final de la clase pedida (o económica), con empate por salida', async () => {
      const caro = await crearVuelo(ds, {
        salida: dentroDe(2 * DIA),
        costoEconomica: 300000,
        costoPrimera: 500000,
      });
      const barato = await crearVuelo(ds, {
        salida: dentroDe(3 * DIA),
        costoEconomica: 100000,
        costoPrimera: 900000,
      });
      const mediaTarde = await crearVuelo(ds, {
        salida: dentroDe(5 * DIA),
        costoEconomica: 200000,
        costoPrimera: 600000,
      });
      const mediaTemprano = await crearVuelo(ds, {
        salida: dentroDe(4 * DIA),
        costoEconomica: 200000,
        costoPrimera: 700000,
      });
      // Con 50 % de descuento, el de 300.000 queda en 150.000 y es el segundo más barato.
      await crearPromocion(ds, caro.codigo, 50);

      const asc = await buscar({ orden: 'PRECIO_ASC' }).expect(200);
      expect(codigos(asc)).toEqual([
        barato.codigo,
        caro.codigo,
        mediaTemprano.codigo,
        mediaTarde.codigo,
      ]);
      const desc = await buscar({ orden: 'PRECIO_DESC' }).expect(200);
      expect(codigos(desc)).toEqual([
        mediaTemprano.codigo,
        mediaTarde.codigo,
        caro.codigo,
        barato.codigo,
      ]);
      const primeraAsc = await buscar({
        orden: 'PRECIO_ASC',
        clase: 'PRIMERA',
      }).expect(200);
      expect(codigos(primeraAsc)).toEqual([
        caro.codigo, // 250.000 con la promoción
        mediaTarde.codigo,
        mediaTemprano.codigo,
        barato.codigo,
      ]);
      const salida = await buscar({ orden: 'SALIDA' }).expect(200);
      expect(codigos(salida)).toEqual([
        caro.codigo,
        barato.codigo,
        mediaTemprano.codigo,
        mediaTarde.codigo,
      ]);
    });

    it('B1.8: entradas inválidas responden 400 con el formato único y mensajes en español', async () => {
      const invalidas: [Record<string, string>, string][] = [
        [{ pasajeros: '0' }, 'pasajeros'],
        [{ pasajeros: '6' }, 'pasajeros'],
        [{ tamano: '51' }, 'tamano'],
        [{ fechaDesde: '2026-13-01' }, 'fechaDesde'],
        [{ fechaHasta: '15/12/2026' }, 'fechaHasta'],
        [{ horaDesde: '25:00' }, 'horaDesde'],
        [{ horaHasta: '10:5' }, 'horaHasta'],
        [{ duracionMaxima: '0' }, 'duracionMaxima'],
        [{ duracionMaxima: '25' }, 'duracionMaxima'],
        [{ origen: 'no-es-uuid' }, 'origen'],
        [{ destino: '123' }, 'destino'],
        [{ precioMaximo: '1500.5' }, 'precioMaximo'],
        [{ precioMaximo: 'barato' }, 'precioMaximo'],
        [{ codigo: '0' }, 'codigo'],
        [{ clase: 'BUSINESS' }, 'clase'],
        [{ tipo: 'LOCAL' }, 'tipo'],
        [{ orden: 'PRECIO' }, 'orden'],
        [{ pagina: '0' }, 'pagina'],
        [{ desconocido: 'x' }, 'desconocido'],
      ];
      for (const [consulta, campo] of invalidas) {
        const r = await buscar(consulta).expect(400);
        const cuerpo = r.body as CuerpoError;
        expect(cuerpo.codigo).toBe('VALIDACION');
        expect(cuerpo.errores?.map((e) => e.campo)).toContain(campo);
        for (const e of cuerpo.errores ?? []) {
          expect(e.mensaje).toMatch(/^[A-ZÁÉÍÓÚ]/);
        }
      }
    });

    it('A3.4: fechas fuera de [hoy, hoy + 365] responden 400 por campo; los bordes, 200', async () => {
      const suma = fechaRelativa;
      const mensaje = `La fecha debe estar entre hoy y dentro de ${HORIZONTE_MAXIMO_DIAS} días.`;
      const ayer = await buscar({ fechaDesde: suma(-1) }).expect(400);
      expect(ayer.body).toMatchObject({
        codigo: 'VALIDACION',
        errores: [{ campo: 'fechaDesde', mensaje }],
      });
      const lejos = await buscar({
        fechaHasta: suma(HORIZONTE_MAXIMO_DIAS + 1),
      }).expect(400);
      expect(lejos.body).toMatchObject({
        codigo: 'VALIDACION',
        errores: [{ campo: 'fechaHasta', mensaje }],
      });
      await buscar({ fechaDesde: suma(0) }).expect(200);
      await buscar({ fechaHasta: suma(HORIZONTE_MAXIMO_DIAS) }).expect(200);
    });

    it('B1.8: fecha hasta anterior a la inicial y hora hasta anterior a la inicial responden 400', async () => {
      const fechas = await buscar({
        fechaDesde: fechaRelativa(40),
        fechaHasta: fechaRelativa(39),
      }).expect(400);
      expect(fechas.body).toMatchObject({
        codigo: 'VALIDACION',
        errores: [
          {
            campo: 'fechaHasta',
            mensaje: 'La fecha final no puede ser anterior a la inicial.',
          },
        ],
      });
      const horas = await buscar({
        horaDesde: '10:00',
        horaHasta: '09:59',
      }).expect(400);
      expect(horas.body).toMatchObject({
        codigo: 'VALIDACION',
        errores: [
          {
            campo: 'horaHasta',
            mensaje: 'La hora final no puede ser anterior a la inicial.',
          },
        ],
      });
    });
  });

  describe('B4. Búsquedas guardadas y roles', () => {
    const conToken = (
      token: string,
      consulta: Record<string, string | number>,
    ) =>
      request(app.getHttpServer())
        .get('/api/vuelos')
        .query(consulta)
        .set('Authorization', `Bearer ${token}`);

    it('B4.1: un cliente con sesión guarda su búsqueda con criterios y fecha', async () => {
      const cuenta = await crearCuenta(ds);
      const pereira = await ciudadPorNombre(ds, 'Pereira');
      await crearVuelo(ds);
      await conToken(firmarToken(cuenta.id), { origen: pereira.id }).expect(
        200,
      );
      const filas = await filasBusqueda();
      expect(filas).toHaveLength(1);
      expect(filas[0].id_cliente).toBe(cuenta.id);
      expect(filas[0].criterios).toEqual({ origen: pereira.id });
      const fecha: { cerca: boolean }[] = await ds.query(
        `SELECT (fecha_hora > now() - interval '1 minute') AS cerca FROM busqueda`,
      );
      expect(fecha[0].cerca).toBe(true);
    });

    it('B4.2: repetir, cambiar de página u ordenar no guarda otra; otro criterio y volver guarda las dos', async () => {
      const cuenta = await crearCuenta(ds);
      const token = firmarToken(cuenta.id);
      const pereira = await ciudadPorNombre(ds, 'Pereira');
      for (let i = 0; i < 11; i++) {
        await crearVuelo(ds, { salida: dentroDe((i + 2) * DIA) });
      }
      const primera = { origen: pereira.id, pasajeros: 2 };
      await conToken(token, primera).expect(200);
      await conToken(token, primera).expect(200);
      await conToken(token, { ...primera, pagina: 2 }).expect(200);
      await conToken(token, { ...primera, orden: 'PRECIO_ASC' }).expect(200);
      await conToken(token, { ...primera, tamano: 5 }).expect(200);
      expect(await filasBusqueda(cuenta.id)).toHaveLength(1);

      await conToken(token, { origen: pereira.id, tipo: 'NACIONAL' }).expect(
        200,
      );
      await conToken(token, primera).expect(200);
      const filas = await filasBusqueda(cuenta.id);
      expect(filas.map((f) => f.criterios)).toEqual([
        { origen: pereira.id, pasajeros: 2 },
        { origen: pereira.id, tipo: 'NACIONAL' },
        { origen: pereira.id, pasajeros: 2 },
      ]);
    });

    it('B4.2: la última búsqueda se compara por cliente, no entre clientes', async () => {
      const a = await crearCuenta(ds);
      const b = await crearCuenta(ds);
      const consulta = { tipo: 'NACIONAL' };
      await conToken(firmarToken(a.id), consulta).expect(200);
      await conToken(firmarToken(b.id), consulta).expect(200);
      expect(await filasBusqueda(a.id)).toHaveLength(1);
      expect(await filasBusqueda(b.id)).toHaveLength(1);
    });

    it('B4.3: sin criterios o solo con pasajeros = 1 no se guarda nada', async () => {
      const cuenta = await crearCuenta(ds);
      const token = firmarToken(cuenta.id);
      await conToken(token, {}).expect(200);
      await conToken(token, { pasajeros: 1 }).expect(200);
      await conToken(token, { orden: 'PRECIO_DESC', pagina: 1 }).expect(200);
      expect(await filasBusqueda()).toHaveLength(0);
    });

    it('B4.4: visitante, administrador, root y token vencido o cuenta BLOQUEADA reciben lo mismo y no guardan nada', async () => {
      const v = await crearVuelo(ds);
      const consulta = { tipo: 'NACIONAL', pasajeros: 2 };
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      const bloqueado = await crearCuenta(ds, {
        estado: EstadoUsuario.BLOQUEADO,
      });
      const pendiente = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        estado: EstadoUsuario.PENDIENTE_REGISTRO,
      });
      const cliente = await crearCuenta(ds);
      const vencido = firmarToken(cliente.id, {
        exp: Math.floor(Date.now() / 1000) - 60,
      });

      const respuestas = [
        await buscar(consulta).expect(200),
        await conToken(firmarToken(admin.id), consulta).expect(200),
        await conToken(firmarToken(root.id), consulta).expect(200),
        await conToken(firmarToken(bloqueado.id), consulta).expect(200),
        await conToken(firmarToken(pendiente.id), consulta).expect(200),
        await conToken(vencido, consulta).expect(200),
        await conToken('basura', consulta).expect(200),
      ];
      for (const r of respuestas) {
        expect(codigos(r)).toEqual([v.codigo]);
        expect(r.body).toEqual(respuestas[0].body);
      }
      expect(await filasBusqueda()).toHaveLength(0);

      // El mismo cliente con el token vigente sí guarda.
      await conToken(firmarToken(cliente.id), consulta).expect(200);
      expect(await filasBusqueda(cliente.id)).toHaveLength(1);
    });

    it('B4.6: un fallo al guardar no impide los resultados y se registra sin datos personales', async () => {
      const cuenta = await crearCuenta(ds);
      const v = await crearVuelo(ds);
      const original = ds.query.bind(ds) as (
        sql: string,
        parametros?: unknown[],
      ) => Promise<unknown>;
      jest
        .spyOn(ds, 'query')
        .mockImplementation(((sql: string, parametros?: unknown[]) =>
          sql.includes('INSERT INTO busqueda')
            ? Promise.reject(new Error(`falló ${cuenta.id} con NACIONAL`))
            : original(sql, parametros)) as never);
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();

      const r = await conToken(firmarToken(cuenta.id), {
        tipo: 'NACIONAL',
      }).expect(200);
      expect(codigos(r)).toEqual([v.codigo]);
      expect(error).toHaveBeenCalled();
      const mensajes = error.mock.calls.map((c) => String(c[0])).join(' ');
      expect(mensajes).not.toContain(cuenta.id);
      expect(mensajes).not.toContain('NACIONAL');
      jest.restoreAllMocks();
      expect(await filasBusqueda()).toHaveLength(0);
    });
  });
});
