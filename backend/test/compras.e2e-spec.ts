import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearItemCarrito,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { nacidoHaceAnios } from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

interface Pagina {
  elementos: {
    id: string;
    codigo: string;
    vuelo: {
      codigo: number;
      origen: string;
      destino: string;
      salida: { zona: string };
    };
    clase: string;
    pasajeros: number;
    total: string;
    cancelable: boolean;
  }[];
  total: number;
  pagina: number;
  tamano: number;
}

describe('Compras: lista de «Mis viajes» (e2e, HU-17 C7)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let idCliente: string;
  let token: string;
  let vueloId: number;

  const get = (ruta: string, tk: string | null = token) => {
    const r = request(app.getHttpServer()).get(ruta);
    return tk ? r.set('Authorization', `Bearer ${tk}`) : r;
  };
  const compra = async (
    opciones: {
      codigoVuelo?: number;
      clases?: Clase[];
      precio?: number;
      creada?: Date;
      cliente?: string;
      estado?: EstadoReserva;
    } = {},
  ) => {
    const estado = opciones.estado ?? EstadoReserva.PAGADA;
    const r = await crearReserva(ds, {
      codigoVuelo: opciones.codigoVuelo ?? vueloId,
      idCliente: opciones.cliente ?? idCliente,
      estado,
      fechaVencimiento:
        estado === EstadoReserva.RESERVADA ? enHoras(10) : undefined,
      tiquetes: (opciones.clases ?? [Clase.ECONOMICA]).map((clase) => ({
        clase,
        precioPagado: opciones.precio ?? 100000,
      })),
    });
    if (opciones.creada) {
      await ds.query(
        `UPDATE reserva SET fecha_creacion = $2 WHERE id_reserva = $1`,
        [r.id, opciones.creada],
      );
    }
    return r;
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
    const c = await crearCuenta(ds, { fechaNacimiento: nacidoHaceAnios(30) });
    idCliente = c.id;
    token = firmarToken(c.id);
    vueloId = (await crearVuelo(ds)).codigo;
  });

  it('C7.2: lista solo las PAGADA del cliente con vuelo por salir, de la más reciente a la más antigua', async () => {
    const antigua = await compra({ creada: enHoras(-5) });
    const reciente = await compra({
      creada: enHoras(-1),
      clases: [Clase.PRIMERA, Clase.PRIMERA],
      precio: 250000,
    });
    // Nada de esto aparece.
    await compra({ estado: EstadoReserva.RESERVADA });
    await compra({ estado: EstadoReserva.CANCELADA });
    await compra({ estado: EstadoReserva.VENCIDA });
    await crearItemCarrito(ds, { codigoVuelo: vueloId, idCliente });
    const otro = await crearCuenta(ds);
    await compra({ cliente: otro.id });
    const realizado = await crearVuelo(ds, { salida: enHoras(-3) });
    await compra({ codigoVuelo: realizado.codigo });
    const cancelado = await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO });
    await compra({ codigoVuelo: cancelado.codigo });

    const r = await get('/api/compras');
    expect(r.status).toBe(200);
    const p = r.body as Pagina;
    expect(p).toMatchObject({ total: 2, pagina: 1, tamano: 10 });
    expect(p.elementos.map((e) => e.id)).toEqual([reciente.id, antigua.id]);
    expect(p.elementos[0]).toMatchObject({
      codigo: reciente.codigo,
      clase: 'PRIMERA',
      pasajeros: 2,
      total: '500000',
      vuelo: { codigo: vueloId, origen: 'Pereira', destino: 'Bogotá' },
    });
    expect(p.elementos[0].vuelo.salida.zona).toBe('UTC-5');
  });

  it('C7.2: 12 compras se reparten en dos páginas de 10 y 2; una página fuera de rango trae lista vacía', async () => {
    for (let i = 0; i < 12; i++) {
      await compra({ creada: enHoras(-i - 1) });
    }
    const p1 = (await get('/api/compras?pagina=1')).body as Pagina;
    const p2 = (await get('/api/compras?pagina=2')).body as Pagina;
    const p3 = (await get('/api/compras?pagina=3')).body as Pagina;
    expect(p1.elementos).toHaveLength(10);
    expect(p2.elementos).toHaveLength(2);
    expect(p3.elementos).toHaveLength(0);
    expect(p3.total).toBe(12);
    const ids = [...p1.elementos, ...p2.elementos].map((e) => e.id);
    expect(new Set(ids).size).toBe(12);
  });

  it('H1.1: cancelable es true con más de 1 h para la salida (1015 a 3 días; 1009 internacional a 2 h) y false con 40 min (1002)', async () => {
    const v1015 = await crearVuelo(ds, {
      origen: 'Cali',
      destino: 'Cartagena',
      salida: enHoras(72),
    });
    const v1002 = await crearVuelo(ds, { salida: enHoras(40 / 60) });
    const v1009 = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Miami',
      salida: enHoras(2),
    });
    const c1015 = await compra({ codigoVuelo: v1015.codigo });
    const c1002 = await compra({ codigoVuelo: v1002.codigo });
    const c1009 = await compra({ codigoVuelo: v1009.codigo });
    const p = (await get('/api/compras')).body as Pagina;
    const porId = new Map(p.elementos.map((e) => [e.id, e.cancelable]));
    expect(porId.get(c1015.id)).toBe(true);
    expect(porId.get(c1002.id)).toBe(false);
    expect(porId.get(c1009.id)).toBe(true);
  });

  it('sin compras trae la lista vacía', async () => {
    const r = await get('/api/compras');
    expect(r.body).toEqual({ elementos: [], total: 0, pagina: 1, tamano: 10 });
  });

  it('una página inválida responde 400', async () => {
    for (const pagina of ['0', '-1', 'abc']) {
      const r = await get(`/api/compras?pagina=${pagina}`);
      expect(r.status).toBe(400);
      expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
    }
  });

  it('401 sin sesión y 403 para administrador y root', async () => {
    expect((await get('/api/compras', null)).status).toBe(401);
    for (const tipo of [TipoUsuario.ADMINISTRADOR, TipoUsuario.ROOT]) {
      const cuenta = await crearCuenta(ds, {
        tipo,
        datosPersonales: true,
        usuario: tipo === TipoUsuario.ROOT ? 'root' : undefined,
      });
      const r = await get('/api/compras', firmarToken(cuenta.id));
      expect(r.status).toBe(403);
      expect((r.body as CuerpoError).codigo).toBe('PROHIBIDO');
    }
  });
});
