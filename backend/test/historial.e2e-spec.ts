import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import {
  etiquetaReserva,
  etiquetaReservaSql,
} from '../src/reservas/dominio/reglas-reserva';
import { estadoEfectivo } from '../src/vuelos/dominio/estado-efectivo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearItemCarrito,
  crearReserva,
  crearTarjeta,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { nacidoHaceAnios } from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

interface Entrada {
  id: string;
  codigo: string;
  etiqueta: string;
  vuelo: {
    codigo: number;
    origen: string;
    destino: string;
    salida: { zona: string; hora: string; fecha: string };
  };
  clase: string;
  pasajeros: number;
  total: string;
}
interface Pagina {
  elementos: Entrada[];
  total: number;
  pagina: number;
  tamano: number;
}

/**
 * Historial de «Mis viajes» (e2e, HU-19, H2.1 a H2.3): etiquetas derivadas sin
 * columnas, orden, paginación y acceso.
 */
describe('Historial (e2e, HU-19)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let idCliente: string;
  let token: string;
  let tarjeta: string;

  const get = (ruta: string, tk: string | null = token) => {
    const r = request(app.getHttpServer()).get(ruta);
    return tk ? r.set('Authorization', `Bearer ${tk}`) : r;
  };
  const historial = async (consulta = '', tk: string | null = token) =>
    (await get(`/api/historial${consulta}`, tk)).body as Pagina;
  /** Fija la fecha de creación a hace `horas` horas (el orden del historial). */
  const creadaHace = (id: string, horas: number) =>
    ds.query(`UPDATE reserva SET fecha_creacion = $2 WHERE id_reserva = $1`, [
      id,
      enHoras(-horas),
    ]);
  const compra = (
    codigoVuelo: number,
    opciones: {
      cliente?: string;
      precios?: number[];
      clase?: Clase;
      estado?: EstadoReserva;
    } = {},
  ) =>
    crearReserva(ds, {
      codigoVuelo,
      idCliente: opciones.cliente ?? idCliente,
      estado: opciones.estado ?? EstadoReserva.PAGADA,
      idTarjeta: opciones.cliente ? undefined : tarjeta,
      tiquetes: (opciones.precios ?? [100000]).map((precioPagado) => ({
        clase: opciones.clase ?? Clase.ECONOMICA,
        precioPagado,
      })),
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
    const c = await crearCuenta(ds, { fechaNacimiento: nacidoHaceAnios(30) });
    idCliente = c.id;
    token = firmarToken(c.id);
    tarjeta = await crearTarjeta(ds, idCliente, 100_000_000);
  });

  it('H2.1: los ocho casos se reparten así: siete van al Historial con su etiqueta y el ítem del carrito, la reserva vigente y la compra por salir no', async () => {
    const porSalir = await crearVuelo(ds, { salida: enHoras(72) });
    const realizado = await crearVuelo(ds, {
      salida: enHoras(-5),
      estado: EstadoVuelo.REALIZADO,
    });
    const salidaPasada = await crearVuelo(ds, { salida: enHoras(-3) });
    const cancelado = await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO });

    const vencida = await crearReserva(ds, {
      codigoVuelo: porSalir.codigo,
      idCliente,
      estado: EstadoReserva.VENCIDA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const sinGuardar = await crearReserva(ds, {
      codigoVuelo: porSalir.codigo,
      idCliente,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(-2),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const cancelada = await crearReserva(ds, {
      codigoVuelo: porSalir.codigo,
      idCliente,
      estado: EstadoReserva.CANCELADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const compraCancelada = await compra(porSalir.codigo);
    await ds.query(
      `UPDATE reserva SET estado = 'CANCELADA', fecha_cancelacion = now() WHERE id_reserva = $1`,
      [compraCancelada.id],
    );
    const compraRealizada = await compra(realizado.codigo);
    const compraSalidaPasada = await compra(salidaPasada.codigo);
    const compraCancelacionAerolinea = await compra(cancelado.codigo);
    // No van al historial.
    await crearReserva(ds, {
      codigoVuelo: porSalir.codigo,
      idCliente,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(10),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    await compra(porSalir.codigo);
    await crearItemCarrito(ds, {
      codigoVuelo: porSalir.codigo,
      idCliente,
    });

    const ordenadas = [
      [vencida, 'VENCIDA'],
      [sinGuardar, 'VENCIDA'],
      [cancelada, 'CANCELADA'],
      [compraCancelada, 'CANCELADA'],
      [compraRealizada, 'REALIZADA'],
      [compraSalidaPasada, 'REALIZADA'],
      [compraCancelacionAerolinea, 'CANCELADA_AEROLINEA'],
    ] as const;
    for (const [i, [r]] of ordenadas.entries()) {
      await creadaHace(r.id, 100 - i);
    }

    const p = await historial();
    expect(p.total).toBe(7);
    // Más reciente primero: el último creado es el de la aerolínea.
    expect(p.elementos.map((e) => [e.codigo, e.etiqueta])).toEqual(
      [...ordenadas].reverse().map(([r, etiqueta]) => [r.codigo, etiqueta]),
    );
    // El estado guardado de la RESERVADA vencida sigue siendo RESERVADA: la etiqueta es derivada (V5).
    const guardada: { estado: string }[] = await ds.query(
      `SELECT estado FROM reserva WHERE id_reserva = $1`,
      [sinGuardar.id],
    );
    expect(guardada[0].estado).toBe('RESERVADA');
    // Y el PROGRAMADO con salida pasada sigue PROGRAMADO en la base (la tarea no ha corrido, V4).
    const v: { estado: string }[] = await ds.query(
      `SELECT estado FROM vuelo WHERE codigo_vuelo = $1`,
      [salidaPasada.codigo],
    );
    expect(v[0].estado).toBe('PROGRAMADO');
  });

  it('H2.2: cada entrada trae código, etiqueta, vuelo y ruta, salida en hora del origen, clase, pasajeros y total', async () => {
    const v = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enHoras(-6),
    });
    const r = await compra(v.codigo, {
      precios: [189000, 211000],
      clase: Clase.PRIMERA,
    });
    const p = await historial();
    expect(p.elementos).toHaveLength(1);
    expect(p.elementos[0]).toMatchObject({
      id: r.id,
      codigo: r.codigo,
      etiqueta: 'REALIZADA',
      clase: 'PRIMERA',
      pasajeros: 2,
      total: '400000',
      vuelo: {
        codigo: v.codigo,
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: { zona: 'UTC-5' },
      },
    });
    expect(p.elementos[0].vuelo.salida.hora).toMatch(/^\d{2}:\d{2}$/);
    // Sin acciones ni datos de otras pantallas.
    expect(Object.keys(p.elementos[0]).sort()).toEqual([
      'clase',
      'codigo',
      'etiqueta',
      'id',
      'pasajeros',
      'total',
      'vuelo',
    ]);
  });

  it('H2.3: 27 entradas van en tres páginas (10, 10 y 7), con el total, y una página fuera de rango trae la lista vacía', async () => {
    const v = await crearVuelo(ds, { salida: enHoras(72) });
    const ids: string[] = [];
    for (let i = 0; i < 27; i++) {
      const r = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.CANCELADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      await creadaHace(r.id, 1000 - i);
      ids.push(r.id);
    }
    const p1 = await historial();
    const p2 = await historial('?pagina=2');
    const p3 = await historial('?pagina=3');
    expect(p1).toMatchObject({ total: 27, pagina: 1, tamano: 10 });
    expect([p1, p2, p3].map((p) => p.elementos.length)).toEqual([10, 10, 7]);
    // Orden global descendente por creación, sin repetir ni saltar entradas.
    expect(
      [...p1.elementos, ...p2.elementos, ...p3.elementos].map((e) => e.id),
    ).toEqual([...ids].reverse());
    const fuera = await historial('?pagina=9');
    expect(fuera).toMatchObject({ elementos: [], total: 27, pagina: 9 });
  });

  it('sin entradas trae la lista vacía', async () => {
    expect(await historial()).toEqual({
      elementos: [],
      total: 0,
      pagina: 1,
      tamano: 10,
    });
  });

  it('una página inválida responde 400', async () => {
    for (const pagina of ['0', '-1', 'abc']) {
      const r = await get(`/api/historial?pagina=${pagina}`);
      expect(r.status).toBe(400);
      expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
    }
  });

  it('K7: solo muestra lo del cliente; 401 sin sesión y 403 para administrador y root', async () => {
    const v = await crearVuelo(ds, { salida: enHoras(72) });
    const otro = await crearCuenta(ds);
    await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: otro.id,
      estado: EstadoReserva.CANCELADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    expect((await historial()).total).toBe(0);
    expect((await get('/api/historial', null)).status).toBe(401);
    for (const tipo of [TipoUsuario.ADMINISTRADOR, TipoUsuario.ROOT]) {
      const cuenta = await crearCuenta(ds, {
        tipo,
        datosPersonales: true,
        usuario: tipo === TipoUsuario.ROOT ? 'root' : undefined,
      });
      const r = await get('/api/historial', firmarToken(cuenta.id));
      expect(r.status).toBe(403);
      expect((r.body as CuerpoError).codigo).toBe('PROHIBIDO');
    }
  });

  describe('el CASE de SQL replica etiquetaReserva (plan §4)', () => {
    const { PROGRAMADO, REALIZADO, CANCELADO } = EstadoVuelo;
    const estados = ['RESERVADA', 'VENCIDA', 'CANCELADA', 'PAGADA'] as const;
    const vuelos: [EstadoVuelo, number][] = [
      [PROGRAMADO, 48],
      [PROGRAMADO, -2],
      [REALIZADO, -2],
      [CANCELADO, 48],
    ];
    const plazos = [-1, 1];

    it('da la misma etiqueta que la función en todas las combinaciones', async () => {
      let casos = 0;
      for (const estado of estados) {
        for (const [estadoVuelo, horas] of vuelos) {
          for (const plazo of plazos) {
            const vencimiento = enHoras(plazo);
            const salida = enHoras(horas);
            const filas: { etiqueta: string }[] = await ds.query(
              `SELECT ${etiquetaReservaSql('r', 'v')} AS etiqueta
               FROM (SELECT $1::text AS estado, $2::timestamptz AS fecha_vencimiento) r,
                    (SELECT $3::text AS estado, $4::timestamptz AS salida) v`,
              [estado, vencimiento, estadoVuelo, salida],
            );
            const esperada = etiquetaReserva({
              estado,
              vencida: estado === 'RESERVADA' && vencimiento <= new Date(),
              estadoVueloEfectivo: estadoEfectivo({
                estado: estadoVuelo,
                salida,
              }),
            });
            expect([
              estado,
              estadoVuelo,
              horas,
              plazo,
              filas[0].etiqueta,
            ]).toEqual([estado, estadoVuelo, horas, plazo, esperada]);
            casos += 1;
          }
        }
      }
      expect(casos).toBe(32);
    });
  });
});
