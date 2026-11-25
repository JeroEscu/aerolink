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

/** Instante de las `hora` del día `fecha` en Colombia (UTC-5). */
const enColombia = (fecha: string, hora: string): Date =>
  aInstante(fecha, hora, 'America/Bogota')!;

describe('Dos flujos de búsqueda (e2e, HU-14, U15)', () => {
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

  describe('B1.1 y B1.2. Regreso sin fechas (flujo 2)', () => {
    it('lista el 202 y los regresos de días posteriores; no el 201, ni uno justo a la llegada; sin 400 por fechas', async () => {
      const v101 = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
      });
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
      const v202 = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(dia, '19:00'),
      });
      const otroDia = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(fechaRelativa(30), '07:00'),
      });

      const r = await buscar({ regresoDe: v101.codigo }).expect(200);
      expect(codigos(r)).toEqual([v202.codigo, otroDia.codigo]);
      expect(codigos(r)).not.toContain(antes.codigo);
      expect(codigos(r)).not.toContain(justo.codigo);
    });

    it('el regreso respeta el horizonte: hoy + 365 aparece y hoy + 366 (insertado directo en la base) no', async () => {
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(fechaRelativa(HORIZONTE_MAXIMO_DIAS - 1), '07:00'),
      });
      const ultimo = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(fechaRelativa(HORIZONTE_MAXIMO_DIAS), '19:00'),
      });
      const pasado = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(fechaRelativa(HORIZONTE_MAXIMO_DIAS + 1), '07:00'),
      });
      const r = await buscar({ regresoDe: ida.codigo }).expect(200);
      expect(codigos(r)).toEqual([ultimo.codigo]);
      expect(codigos(r)).not.toContain(pasado.codigo);
      expect((r.body as Pagina).total).toBe(1);
    });

    it('con 3 pasajeros, un regreso con 2 cupos por clase no aparece (U11)', async () => {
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
      await vender(justo.codigo, Clase.ECONOMICA, 123);
      await vender(justo.codigo, Clase.PRIMERA, 23);
      const dos = await buscar({ regresoDe: ida.codigo, pasajeros: 2 }).expect(
        200,
      );
      expect(codigos(dos)).toEqual([justo.codigo, libre.codigo]);
      const tres = await buscar({ regresoDe: ida.codigo, pasajeros: 3 }).expect(
        200,
      );
      expect(codigos(tres)).toEqual([libre.codigo]);
    });
  });

  describe('B1.3. Reglas de tipoViaje (U15)', () => {
    it('solo ida y ida y vuelta sin día exacto, origen, destino, o con origen = destino responden 400 en su campo, en español', async () => {
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const medellin = await ciudadPorNombre(ds, 'Medellín');
      const completa = {
        tipoViaje: 'SOLO_IDA',
        origen: bogota.id,
        destino: medellin.id,
        fechaDesde: dia,
        fechaHasta: dia,
      };
      const casos: [Record<string, string>, string, string][] = [
        [
          { ...completa, fechaHasta: fechaRelativa(11) },
          'fechaDesde',
          'La fecha del viaje es un solo día.',
        ],
        [
          { tipoViaje: 'SOLO_IDA', origen: bogota.id, destino: medellin.id },
          'fechaDesde',
          'La fecha del viaje es un solo día.',
        ],
        [{ ...completa, origen: '' }, 'origen', 'Elige el origen.'],
        [{ ...completa, destino: '' }, 'destino', 'Elige el destino.'],
        [
          { ...completa, destino: bogota.id },
          'destino',
          'El destino debe ser distinto del origen.',
        ],
        [
          { ...completa, fechaRegreso: dia },
          'fechaRegreso',
          'La fecha de regreso solo se usa en ida y vuelta.',
        ],
        [
          { ...completa, tipoViaje: 'IDA_Y_VUELTA' },
          'fechaRegreso',
          'La fecha de regreso es obligatoria en ida y vuelta.',
        ],
      ];
      for (const [consulta, campo, mensaje] of casos) {
        const sinVacios = Object.fromEntries(
          Object.entries(consulta).filter(([, v]) => v !== ''),
        );
        const r = await buscar(sinVacios).expect(400);
        const cuerpo = r.body as CuerpoError;
        expect(cuerpo.codigo).toBe('VALIDACION');
        expect(cuerpo.errores).toEqual([{ campo, mensaje }]);
      }
      await buscar(completa).expect(200);
    });

    it('solo ida devuelve los vuelos del día exacto con cupo', async () => {
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const medellin = await ciudadPorNombre(ds, 'Medellín');
      const v101 = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
      });
      await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(fechaRelativa(11), '07:00'),
      });
      const r = await buscar({
        tipoViaje: 'SOLO_IDA',
        origen: bogota.id,
        destino: medellin.id,
        fechaDesde: dia,
        fechaHasta: dia,
      }).expect(200);
      expect(codigos(r)).toEqual([v101.codigo]);
    });
  });

  describe('B1.4. Guardado del flujo 1 (solo ida)', () => {
    it('una sola fila con los campos del formulario y el tipo, tras filtros, orden, código y página', async () => {
      const cuenta = await crearCuenta(ds);
      const token = firmarToken(cuenta.id);
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const medellin = await ciudadPorNombre(ds, 'Medellín');
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
      });
      const formulario = {
        tipoViaje: 'SOLO_IDA',
        origen: bogota.id,
        destino: medellin.id,
        fechaDesde: dia,
        fechaHasta: dia,
        pasajeros: 2,
      };
      await conToken(token, formulario).expect(200);
      await conToken(token, {
        ...formulario,
        horaDesde: '06:00',
        precioMinimo: 100000,
        precioMaximo: 900000,
        clase: 'ECONOMICA',
        duracionMaxima: 5,
      }).expect(200);
      await conToken(token, { ...formulario, orden: 'PRECIO_DESC' }).expect(
        200,
      );
      await conToken(token, { ...formulario, pagina: 2 }).expect(200);
      // Comprobación del vuelo elegido del flujo 1: mismos campos más código.
      await conToken(token, {
        ...formulario,
        codigo: ida.codigo,
        tamano: 1,
      }).expect(200);

      const filas = await filasBusqueda(cuenta.id);
      expect(filas).toHaveLength(1);
      expect(filas[0].criterios).toEqual(formulario);
    });

    it('visitante, administrador y root no guardan', async () => {
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const root = await crearCuenta(ds, { tipo: TipoUsuario.ROOT });
      const formulario = {
        tipoViaje: 'SOLO_IDA',
        origen: (await ciudadPorNombre(ds, 'Bogotá')).id,
        destino: (await ciudadPorNombre(ds, 'Medellín')).id,
        fechaDesde: dia,
        fechaHasta: dia,
      };
      await buscar(formulario).expect(200);
      await conToken(firmarToken(admin.id), formulario).expect(200);
      await conToken(firmarToken(root.id), formulario).expect(200);
      expect(await filasBusqueda()).toHaveLength(0);
    });
  });

  describe('B1.5 y B1.6. Comprobación del vuelo elegido (elegido)', () => {
    it('devuelve ese único vuelo si es visible y tiene cupo para los pasajeros', async () => {
      const elegido = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
      });
      await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '18:00'),
      });
      const r = await buscar({ elegido: elegido.codigo, pasajeros: 2 }).expect(
        200,
      );
      expect(codigos(r)).toEqual([elegido.codigo]);
      expect((r.body as Pagina).total).toBe(1);
    });

    it('un vuelo cancelado, dentro del cierre, sin cupo o inexistente da 0 elementos con 200', async () => {
      const cancelado = await crearVuelo(ds, {
        salida: enColombia(dia, '07:00'),
        estado: EstadoVuelo.CANCELADO,
      });
      const cierre = await crearVuelo(ds, {
        salida: new Date(Date.now() + 59 * MIN),
      });
      const sinCupo = await crearVuelo(ds, {
        salida: enColombia(dia, '08:00'),
      });
      await vender(sinCupo.codigo, Clase.ECONOMICA, 123);
      await vender(sinCupo.codigo, Clase.PRIMERA, 23);

      for (const codigo of [cancelado.codigo, cierre.codigo, 999999]) {
        const r = await buscar({ elegido: codigo }).expect(200);
        expect(codigos(r)).toEqual([]);
        expect((r.body as Pagina).total).toBe(0);
      }
      const dos = await buscar({
        elegido: sinCupo.codigo,
        pasajeros: 2,
      }).expect(200);
      expect(codigos(dos)).toEqual([sinCupo.codigo]);
      const tres = await buscar({
        elegido: sinCupo.codigo,
        pasajeros: 3,
      }).expect(200);
      expect(codigos(tres)).toEqual([]);
    });

    it('con otro criterio que no sea pasajeros, página, tamaño u orden responde 400 en elegido', async () => {
      const v = await crearVuelo(ds, { salida: enColombia(dia, '07:00') });
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const mensaje =
        'La comprobación de un vuelo elegido solo admite pasajeros.';
      const combinaciones: Record<string, string | number>[] = [
        { origen: bogota.id },
        { destino: bogota.id },
        { fechaDesde: dia },
        { fechaHasta: dia },
        { horaDesde: '06:00' },
        { horaHasta: '12:00' },
        { precioMinimo: 100000 },
        { precioMaximo: 900000 },
        { clase: 'ECONOMICA' },
        { tipo: 'NACIONAL' },
        { duracionMaxima: 5 },
        { codigo: v.codigo },
        { tipoViaje: 'SOLO_IDA' },
        { fechaRegreso: dia },
        { regresoDe: v.codigo },
      ];
      for (const extra of combinaciones) {
        const r = await buscar({ elegido: v.codigo, ...extra }).expect(400);
        const cuerpo = r.body as CuerpoError;
        expect(cuerpo.codigo).toBe('VALIDACION');
        expect(cuerpo.errores).toContainEqual({ campo: 'elegido', mensaje });
      }
      await buscar({
        elegido: v.codigo,
        pasajeros: 1,
        pagina: 1,
        tamano: 1,
        orden: 'PRECIO_ASC',
      }).expect(200);
    });

    it('un elegido con formato inválido responde 400', async () => {
      for (const valor of ['0', 'abc', '1.5']) {
        const r = await buscar({ elegido: valor }).expect(400);
        expect((r.body as CuerpoError).errores?.map((e) => e.campo)).toContain(
          'elegido',
        );
      }
    });
  });

  describe('B1.5. Guardado del flujo 2', () => {
    it('solo se guardan las búsquedas de la lista; elegido y el regreso no crean filas', async () => {
      const cuenta = await crearCuenta(ds);
      const token = firmarToken(cuenta.id);
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enColombia(dia, '07:00'),
      });
      const regreso = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
        salida: enColombia(dia, '19:00'),
      });
      const bogota = await ciudadPorNombre(ds, 'Bogotá');

      // Lista del flujo 2 (como la 010): una fila.
      const lista = { origen: bogota.id, fechaDesde: dia, pasajeros: 2 };
      await conToken(token, lista).expect(200);
      // Elegir el vuelo: comprobación, lista de regreso y comprobación del regreso.
      await conToken(token, { elegido: ida.codigo, pasajeros: 2 }).expect(200);
      await conToken(token, {
        regresoDe: ida.codigo,
        pasajeros: 2,
        horaDesde: '10:00',
        clase: 'ECONOMICA',
      }).expect(200);
      const r = await conToken(token, {
        regresoDe: ida.codigo,
        codigo: regreso.codigo,
        pasajeros: 2,
        tamano: 1,
      }).expect(200);
      expect(codigos(r)).toEqual([regreso.codigo]);
      await conToken(token, { elegido: ida.codigo, pasajeros: 2 }).expect(200);

      const filas = await filasBusqueda(cuenta.id);
      expect(filas).toHaveLength(1);
      expect(filas[0].criterios).toEqual(lista);
    });
  });

  describe('B1.7. Sin cambios para ida y vuelta con ruta y la búsqueda abierta', () => {
    it('ida y vuelta con ruta guarda una fila con regreso; la búsqueda abierta conserva sus filtros en el guardado', async () => {
      const cuenta = await crearCuenta(ds);
      const token = firmarToken(cuenta.id);
      const bogota = await ciudadPorNombre(ds, 'Bogotá');
      const medellin = await ciudadPorNombre(ds, 'Medellín');
      const formulario = {
        tipoViaje: 'IDA_Y_VUELTA',
        origen: bogota.id,
        destino: medellin.id,
        fechaDesde: dia,
        fechaHasta: dia,
        fechaRegreso: fechaRelativa(15),
      };
      await conToken(token, formulario).expect(200);
      await conToken(token, { ...formulario, horaDesde: '06:00' }).expect(200);
      const abierta = {
        fechaDesde: dia,
        fechaHasta: fechaRelativa(12),
        horaDesde: '06:00',
      };
      await conToken(token, abierta).expect(200);

      const filas = await filasBusqueda(cuenta.id);
      expect(filas).toHaveLength(2);
      expect(filas[0].criterios).toEqual(formulario);
      expect(filas[1].criterios).toEqual(abierta);
    });
  });
});
