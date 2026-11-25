import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { hoyEnColombia } from '../src/common/validaciones/fecha-nacimiento';
import { HORIZONTE_MAXIMO_DIAS } from '../src/vuelos/constantes-vuelos';
import { aInstante } from '../src/vuelos/dominio/hora-vuelo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  ciudadPorNombre,
  crearCliente,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

interface Pagina {
  elementos: { codigo: number }[];
  total: number;
  pagina: number;
  tamano: number;
}

const MIN = 60_000;

/** Fecha AAAA-MM-DD de hoy en Colombia más `dias`. */
function fechaRelativa(dias: number): string {
  const [a, m, d] = hoyEnColombia().split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** Instante de las `hora` del día `fecha` en Bogotá y Medellín (UTC-5). */
const enColombia = (fecha: string, hora: string): Date =>
  aInstante(fecha, hora, 'America/Bogota')!;

describe('Búsqueda de ida y vuelta (e2e, HU-14 ampliada, U12)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  const buscar = (consulta: Record<string, string | number> = {}) =>
    request(app.getHttpServer()).get('/api/vuelos').query(consulta);
  const conToken = (token: string, consulta: Record<string, string | number>) =>
    buscar(consulta).set('Authorization', `Bearer ${token}`);
  const codigos = (r: { body: unknown }) =>
    (r.body as Pagina).elementos.map((e) => e.codigo);
  const filasBusqueda = (idCliente?: string) =>
    ds.query<{ id_cliente: string; criterios: Record<string, unknown> }[]>(
      `SELECT id_cliente, criterios FROM busqueda
       ${idCliente ? 'WHERE id_cliente = $1' : ''} ORDER BY fecha_hora, id_busqueda`,
      idCliente ? [idCliente] : [],
    );
  const vender = async (codigoVuelo: number, clase: Clase, cantidad: number) =>
    crearReserva(ds, {
      codigoVuelo,
      idCliente: await crearCliente(ds),
      estado: EstadoReserva.PAGADA,
      tiquetes: Array.from({ length: cantidad }, () => ({ clase })),
    });

  const dia = fechaRelativa(10); // día de la ida y del regreso (I = R)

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

  describe('B1. Regreso de un vuelo (regresoDe)', () => {
    it('B1.1: solo salen los vuelos de la ruta invertida que salen después de la llegada; justo a la hora de llegada no', async () => {
      // 101: Bogotá → Medellín a las 07:00; 102: a las 18:00.
      const v101 = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
      });
      await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '18:00'),
      });
      // Regresos: uno que sale 1 minuto antes de la llegada, uno justo a la
      // llegada, uno 1 minuto después y el 202 de la tarde.
      const antes = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: new Date(v101.llegada.getTime() - MIN),
      });
      const justo = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: v101.llegada,
      });
      const despues = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: new Date(v101.llegada.getTime() + MIN),
      });
      const tarde = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(dia, '19:00'),
      });
      // Otra ruta y el mismo sentido de la ida: no aparecen.
      await crearVuelo(ds, {
        origen: 'Cali',
        destino: 'Bogotá',
        salida: enColombia(dia, '20:00'),
      });

      const r = await buscar({ regresoDe: v101.codigo }).expect(200);
      expect(codigos(r)).toEqual([despues.codigo, tarde.codigo]);
      expect((r.body as Pagina).total).toBe(2);
      expect(codigos(r)).not.toContain(justo.codigo);
      expect(codigos(r)).not.toContain(antes.codigo);

      // Con el día del regreso y la página sigue contando bien.
      const delDia = await buscar({
        regresoDe: v101.codigo,
        fechaDesde: dia,
        fechaHasta: dia,
        tamano: 1,
        pagina: 2,
      }).expect(200);
      expect(codigos(delDia)).toEqual([tarde.codigo]);
      expect((delDia.body as Pagina).total).toBe(2);
    });

    it('B1.1: el vuelo de ida puede estar en cualquier estado (cancelado) y su regreso se busca igual', async () => {
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
        estado: EstadoVuelo.CANCELADO,
      });
      const regreso = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(dia, '19:00'),
      });
      const r = await buscar({ regresoDe: ida.codigo }).expect(200);
      expect(codigos(r)).toEqual([regreso.codigo]);
    });

    it('E3: regresoDe acepta precioMinimo y precioMaximo (inclusivos)', async () => {
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
      });
      const barato = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(dia, '17:00'),
        costoEconomica: 150000,
        costoPrimera: 400000,
      });
      const caro = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(dia, '19:00'),
        costoEconomica: 300000,
        costoPrimera: 600000,
      });
      const con = (extra: Record<string, number>) =>
        buscar({ regresoDe: ida.codigo, ...extra }).then((r) => codigos(r));
      expect(await con({ precioMinimo: 150000 })).toEqual([
        barato.codigo,
        caro.codigo,
      ]);
      expect(await con({ precioMinimo: 150001 })).toEqual([caro.codigo]);
      expect(await con({ precioMinimo: 150000, precioMaximo: 150000 })).toEqual(
        [barato.codigo],
      );
      await buscar({
        regresoDe: ida.codigo,
        precioMinimo: 300001,
        precioMaximo: 300000,
      }).expect(400);
    });

    it('B1.2: un código inexistente responde 400 VALIDACION en regresoDe, no 500', async () => {
      const r = await buscar({ regresoDe: 999999 }).expect(400);
      const cuerpo = r.body as CuerpoError;
      expect(cuerpo.codigo).toBe('VALIDACION');
      expect(cuerpo.errores).toEqual([
        { campo: 'regresoDe', mensaje: 'No encontramos el vuelo de ida.' },
      ]);
    });

    it('B1.2: regresoDe con origen, destino o tipoViaje responde 400 en regresoDe', async () => {
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
      });
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const combinaciones: Record<string, string | number>[] = [
        { origen: bogota.id },
        { destino: bogota.id },
        {
          tipoViaje: 'IDA_Y_VUELTA',
          fechaDesde: dia,
          fechaHasta: dia,
          fechaRegreso: dia,
        },
      ];
      for (const extra of combinaciones) {
        const r = await buscar({ regresoDe: ida.codigo, ...extra }).expect(400);
        const cuerpo = r.body as CuerpoError;
        expect(cuerpo.codigo).toBe('VALIDACION');
        expect(cuerpo.errores).toContainEqual({
          campo: 'regresoDe',
          mensaje:
            'El regreso de un vuelo no se combina con origen, destino ni tipo de viaje.',
        });
      }
    });

    it('B1.2: un regresoDe con formato inválido responde 400', async () => {
      for (const valor of ['0', 'abc', '1.5']) {
        const r = await buscar({ regresoDe: valor }).expect(400);
        expect((r.body as CuerpoError).errores?.map((e) => e.campo)).toContain(
          'regresoDe',
        );
      }
    });

    it('B1.3: las reglas de tipoViaje y fechaRegreso responden 400 en su campo, en español', async () => {
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const medellin = await ciudadPorNombre(ds, 'Medellín');
      const ruta = { origen: bogota.id, destino: medellin.id };
      const ida = {
        tipoViaje: 'IDA_Y_VUELTA',
        ...ruta,
        fechaDesde: dia,
        fechaHasta: dia,
      };
      const casos: [Record<string, string>, string, string][] = [
        [
          { ...ida },
          'fechaRegreso',
          'La fecha de regreso es obligatoria en ida y vuelta.',
        ],
        [
          { tipoViaje: 'IDA_Y_VUELTA', ...ruta, fechaRegreso: dia },
          'fechaDesde',
          'La fecha del viaje es un solo día.',
        ],
        [
          {
            tipoViaje: 'IDA_Y_VUELTA',
            ...ruta,
            fechaDesde: dia,
            fechaHasta: fechaRelativa(11),
            fechaRegreso: fechaRelativa(12),
          },
          'fechaDesde',
          'La fecha del viaje es un solo día.',
        ],
        [
          { ...ida, fechaRegreso: fechaRelativa(9) },
          'fechaRegreso',
          'La fecha de regreso no puede ser anterior a la de ida.',
        ],
        [
          { ...ida, fechaRegreso: fechaRelativa(HORIZONTE_MAXIMO_DIAS + 1) },
          'fechaRegreso',
          `La fecha debe estar entre hoy y dentro de ${HORIZONTE_MAXIMO_DIAS} días.`,
        ],
        [
          { fechaRegreso: dia },
          'fechaRegreso',
          'La fecha de regreso solo se usa en ida y vuelta.',
        ],
        [
          { tipoViaje: 'SOLO_VUELTA' },
          'tipoViaje',
          'El tipo de viaje debe ser SOLO_IDA o IDA_Y_VUELTA.',
        ],
      ];
      for (const [consulta, campo, mensaje] of casos) {
        const r = await buscar(consulta).expect(400);
        const cuerpo = r.body as CuerpoError;
        expect(cuerpo.codigo).toBe('VALIDACION');
        expect(cuerpo.errores).toContainEqual({ campo, mensaje });
      }
      // Bordes válidos: regreso el mismo día de la ida y el último día del horizonte.
      await buscar({ ...ida, fechaRegreso: dia }).expect(200);
      await buscar({
        ...ida,
        fechaRegreso: fechaRelativa(HORIZONTE_MAXIMO_DIAS),
      }).expect(200);
    });

    it('B1.3 (U15): ida y vuelta sin origen, sin destino o con la misma ciudad responde 400; ya no hay «Cualquier» con tipo de viaje', async () => {
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const medellin = await ciudadPorNombre(ds, 'Medellín');
      const base = {
        tipoViaje: 'IDA_Y_VUELTA',
        fechaDesde: dia,
        fechaHasta: dia,
        fechaRegreso: dia,
      };
      const casos: [Record<string, string>, string, string][] = [
        [{ ...base, destino: medellin.id }, 'origen', 'Elige el origen.'],
        [{ ...base, origen: bogota.id }, 'destino', 'Elige el destino.'],
        [
          { ...base, origen: bogota.id, destino: bogota.id },
          'destino',
          'El destino debe ser distinto del origen.',
        ],
      ];
      for (const [consulta, campo, mensaje] of casos) {
        const r = await buscar(consulta).expect(400);
        expect((r.body as CuerpoError).errores).toEqual([{ campo, mensaje }]);
      }
      await buscar({ ...base, origen: bogota.id, destino: medellin.id }).expect(
        200,
      );
    });

    it('B1.4: con 3 pasajeros, un regreso con 2 cupos por clase no aparece (U11)', async () => {
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
      });
      const justo = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(dia, '19:00'),
      });
      const libre = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(dia, '20:00'),
      });
      await vender(justo.codigo, Clase.ECONOMICA, 123); // quedan 2
      await vender(justo.codigo, Clase.PRIMERA, 23); // quedan 2

      const dos = await buscar({ regresoDe: ida.codigo, pasajeros: 2 }).expect(
        200,
      );
      expect(codigos(dos)).toEqual([justo.codigo, libre.codigo]);
      const tres = await buscar({ regresoDe: ida.codigo, pasajeros: 3 }).expect(
        200,
      );
      expect(codigos(tres)).toEqual([libre.codigo]);
      expect((tres.body as Pagina).total).toBe(1);
    });

    it('B1.5: un regreso a las 23:30 de Medellín aparece en el día R aunque en UTC sea R + 1', async () => {
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
      });
      const salida = enColombia(dia, '23:30');
      expect(salida.toISOString().startsWith(fechaRelativa(11))).toBe(true);
      const tarde = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida,
      });
      const r = await buscar({
        regresoDe: ida.codigo,
        fechaDesde: dia,
        fechaHasta: dia,
      }).expect(200);
      expect(codigos(r)).toEqual([tarde.codigo]);
      const siguiente = await buscar({
        regresoDe: ida.codigo,
        fechaDesde: fechaRelativa(11),
        fechaHasta: fechaRelativa(11),
      }).expect(200);
      expect(codigos(siguiente)).toEqual([]);
    });
  });

  describe('B1.6. Guardado una sola vez (U6)', () => {
    it('una fila con los campos del formulario tras filtros, orden, código y página; con regresoDe no guarda', async () => {
      const cuenta = await crearCuenta(ds);
      const token = firmarToken(cuenta.id);
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const medellin = await ciudadPorNombre(ds, 'Medellín');
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
      });
      await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(dia, '19:00'),
      });
      const formulario = {
        origen: bogota.id,
        destino: medellin.id,
        fechaDesde: dia,
        fechaHasta: dia,
        pasajeros: 2,
        tipoViaje: 'IDA_Y_VUELTA',
        fechaRegreso: dia,
      };

      await conToken(token, formulario).expect(200);
      expect(await filasBusqueda(cuenta.id)).toHaveLength(1);
      await conToken(token, {
        ...formulario,
        horaDesde: '06:00',
        precioMinimo: 100000,
        precioMaximo: 900000,
        clase: 'ECONOMICA',
      }).expect(200);
      await conToken(token, { ...formulario, orden: 'PRECIO_DESC' }).expect(
        200,
      );
      // Comprobación del vuelo de ida elegido.
      await conToken(token, {
        ...formulario,
        codigo: ida.codigo,
        tamano: 1,
      }).expect(200);
      await conToken(token, { ...formulario, pagina: 2 }).expect(200);
      // Paso 2 y resumen: no guardan.
      await conToken(token, {
        regresoDe: ida.codigo,
        fechaDesde: dia,
        fechaHasta: dia,
        pasajeros: 2,
      }).expect(200);
      await conToken(token, {
        regresoDe: ida.codigo,
        fechaDesde: dia,
        fechaHasta: dia,
        pasajeros: 2,
        codigo: ida.codigo,
        tamano: 1,
      }).expect(200);

      const filas = await filasBusqueda(cuenta.id);
      expect(filas).toHaveLength(1);
      expect(filas[0].criterios).toEqual(formulario);
    });

    it('un cliente que solo consulta regresoDe no guarda nada, y visitante, administrador y root tampoco', async () => {
      const cliente = await crearCuenta(ds);
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
      });
      const formulario = {
        origen: (await ciudadPorNombre(ds, 'Bogotá')).id,
        destino: (await ciudadPorNombre(ds, 'Medellín')).id,
        fechaDesde: dia,
        fechaHasta: dia,
        tipoViaje: 'IDA_Y_VUELTA',
        fechaRegreso: dia,
      };
      await conToken(firmarToken(cliente.id), {
        regresoDe: ida.codigo,
        pasajeros: 2,
      }).expect(200);
      await buscar(formulario).expect(200);
      await conToken(firmarToken(admin.id), formulario).expect(200);
      await conToken(firmarToken(root.id), formulario).expect(200);
      expect(await filasBusqueda()).toHaveLength(0);
    });

    it('otra búsqueda entre medias hace que volver al formulario guarde otra fila', async () => {
      const cuenta = await crearCuenta(ds);
      const token = firmarToken(cuenta.id);
      const formulario = {
        origen: (await ciudadPorNombre(ds, 'Bogotá')).id,
        destino: (await ciudadPorNombre(ds, 'Medellín')).id,
        fechaDesde: dia,
        fechaHasta: dia,
        tipoViaje: 'IDA_Y_VUELTA',
        fechaRegreso: dia,
      };
      await conToken(token, formulario).expect(200);
      await conToken(token, { tipo: 'NACIONAL' }).expect(200);
      await conToken(token, formulario).expect(200);
      expect(await filasBusqueda(cuenta.id)).toHaveLength(3);
    });
  });

  describe('B1.7. Búsqueda abierta (sin tipo de viaje) no cambia', () => {
    it('una búsqueda abierta con rango y filtros se guarda y resuelve como antes', async () => {
      const cuenta = await crearCuenta(ds);
      const token = firmarToken(cuenta.id);
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
      });
      const consulta = {
        fechaDesde: dia,
        fechaHasta: fechaRelativa(12),
        horaDesde: '06:00',
        codigo: v.codigo,
      };
      const r = await conToken(token, consulta).expect(200);
      expect(codigos(r)).toEqual([v.codigo]);
      const filas = await filasBusqueda(cuenta.id);
      expect(filas).toHaveLength(1);
      expect(filas[0].criterios).toEqual(consulta);
    });
  });
});
