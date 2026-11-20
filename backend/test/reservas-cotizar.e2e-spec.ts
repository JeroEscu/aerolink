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
  crearPromocion,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { nacidoHaceAnios, ocuparCupos } from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);
const enDias = (d: number) => enHoras(d * 24);

interface Cotizacion {
  vuelos: {
    codigo: number;
    clase: string;
    precioTiquete: string;
    porcentajeDescuento: number;
    subtotal: string;
    vencimientoEstimado: string;
    origen: string;
    destino: string;
    salida: { hora: string; zona: string };
  }[];
  total: string;
}

describe('Reservas: cotización (e2e, HU-15 R1)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let token: string;
  let idCliente: string;

  const cotizar = (
    cuerpo: Record<string, unknown>,
    tk: string | null = token,
  ) => {
    const r = request(app.getHttpServer()).post('/api/reservas/cotizacion');
    if (tk) {
      r.set('Authorization', `Bearer ${tk}`);
    }
    return r.send(cuerpo);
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
    const cliente = await crearCuenta(ds, {
      fechaNacimiento: nacidoHaceAnios(30),
    });
    idCliente = cliente.id;
    token = firmarToken(cliente.id);
  });

  it('R1.6: 200 con el precio con promoción, el subtotal y el total', async () => {
    const v = await crearVuelo(ds, {
      costoEconomica: 210000,
      costoPrimera: 400000,
    });
    await crearPromocion(ds, v.codigo, 10);
    const r = await cotizar({
      pasajeros: 2,
      vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }],
    });
    expect(r.status).toBe(200);
    const c = r.body as Cotizacion;
    expect(c.vuelos).toHaveLength(1);
    expect(c.vuelos[0]).toMatchObject({
      codigo: v.codigo,
      clase: 'ECONOMICA',
      precioTiquete: '189000',
      porcentajeDescuento: 10,
      subtotal: '378000',
      origen: 'Pereira',
      destino: 'Bogotá',
    });
    expect(c.vuelos[0].salida.zona).toBe('UTC-5');
    expect(c.total).toBe('378000');
  });

  it('con Primera usa el costo de primera y sin promoción el porcentaje es 0', async () => {
    const v = await crearVuelo(ds, {
      costoEconomica: 210000,
      costoPrimera: 400000,
    });
    const r = await cotizar({
      pasajeros: 3,
      vuelos: [{ codigo: v.codigo, clase: 'PRIMERA' }],
    });
    expect(r.status).toBe(200);
    const c = r.body as Cotizacion;
    expect(c.vuelos[0]).toMatchObject({
      precioTiquete: '400000',
      porcentajeDescuento: 0,
      subtotal: '1200000',
    });
  });

  it('el vencimiento estimado es 24 h, o el cierre de ventas si llega antes (J6)', async () => {
    const lejano = await crearVuelo(ds, { salida: enDias(5) });
    const cercano = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Medellín',
      salida: enHoras(20),
    });
    const antes = Date.now();
    const r = await cotizar({
      pasajeros: 1,
      vuelos: [
        { codigo: lejano.codigo, clase: 'ECONOMICA' },
        { codigo: cercano.codigo, clase: 'ECONOMICA' },
      ],
    });
    expect(r.status).toBe(200);
    const c = r.body as Cotizacion;
    const v0 = new Date(c.vuelos[0].vencimientoEstimado).getTime();
    expect(Math.abs(v0 - (antes + 24 * HORA_MS))).toBeLessThan(60_000);
    expect(new Date(c.vuelos[1].vencimientoEstimado).getTime()).toBe(
      cercano.salida.getTime() - HORA_MS,
    );
  });

  it('ida y vuelta: dos vuelos con clases distintas y el total suma los subtotales', async () => {
    const ida = await crearVuelo(ds, {
      costoEconomica: 100000,
      costoPrimera: 300000,
    });
    const vuelta = await crearVuelo(ds, {
      origen: 'Bogotá',
      destino: 'Pereira',
      costoEconomica: 120000,
      costoPrimera: 250000,
      salida: enDias(4),
    });
    const r = await cotizar({
      pasajeros: 3,
      vuelos: [
        { codigo: ida.codigo, clase: 'ECONOMICA' },
        { codigo: vuelta.codigo, clase: 'PRIMERA' },
      ],
    });
    expect(r.status).toBe(200);
    const c = r.body as Cotizacion;
    expect(c.vuelos.map((x) => x.subtotal)).toEqual(['300000', '750000']);
    expect(c.total).toBe('1050000');
  });

  describe('edad (J5, O4)', () => {
    it('403 MENOR_DE_EDAD para un cliente de 17 años', async () => {
      const menor = await crearCuenta(ds, {
        fechaNacimiento: nacidoHaceAnios(18, 1),
      });
      const v = await crearVuelo(ds);
      const r = await cotizar(
        { pasajeros: 1, vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }] },
        firmarToken(menor.id),
      );
      expect(r.status).toBe(403);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('MENOR_DE_EDAD');
      expect(e.mensaje).toBe('Debes ser mayor de edad para reservar.');
    });

    it('el día en que cumple 18 años sí puede (200)', async () => {
      const hoy = await crearCuenta(ds, {
        fechaNacimiento: nacidoHaceAnios(18),
      });
      const v = await crearVuelo(ds);
      const r = await cotizar(
        { pasajeros: 1, vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }] },
        firmarToken(hoy.id),
      );
      expect(r.status).toBe(200);
    });
  });

  describe('vuelo no disponible (J7, U2, V4)', () => {
    const pedir = (codigo: number) =>
      cotizar({ pasajeros: 1, vuelos: [{ codigo, clase: 'ECONOMICA' }] });

    it('409 con la venta cerrada: salida a 50 minutos (nacional)', async () => {
      const v = await crearVuelo(ds, {
        salida: new Date(Date.now() + 50 * 60_000),
      });
      const r = await pedir(v.codigo);
      expect(r.status).toBe(409);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('VUELO_NO_DISPONIBLE');
      expect(e.mensaje).toBe(
        `El vuelo ${v.codigo} ya no está a la venta. Elige otro vuelo con «Cambiar vuelo».`,
      );
    });

    it('409 internacional a menos de 3 h', async () => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Madrid',
        salida: enHoras(2.5),
      });
      expect(v.tipo).toBe('INTERNACIONAL');
      const r = await pedir(v.codigo);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
    });

    it('409 con el vuelo cancelado', async () => {
      const v = await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO });
      const r = await pedir(v.codigo);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
    });

    it('409 con un código que no existe', async () => {
      const r = await pedir(999999);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
    });

    it('el error del segundo vuelo no oculta al primero: gana el primero de la petición', async () => {
      const malo = await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO });
      const bueno = await crearVuelo(ds, { origen: 'Bogotá', destino: 'Cali' });
      const r = await cotizar({
        pasajeros: 1,
        vuelos: [
          { codigo: bueno.codigo, clase: 'ECONOMICA' },
          { codigo: malo.codigo, clase: 'ECONOMICA' },
        ],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).mensaje).toContain(String(malo.codigo));
    });
  });

  it('409 CUPO_INSUFICIENTE: nombra el vuelo, la cantidad y la clase', async () => {
    const v = await crearVuelo(ds);
    const otro = await crearCuenta(ds);
    // Nacional: 125 económicas. Quedan 2.
    await ocuparCupos(ds, v.codigo, Clase.ECONOMICA, 123, otro.id);
    const r = await cotizar({
      pasajeros: 3,
      vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }],
    });
    expect(r.status).toBe(409);
    const e = r.body as CuerpoError;
    expect(e.codigo).toBe('CUPO_INSUFICIENTE');
    expect(e.mensaje).toBe(
      `El vuelo ${v.codigo} ya no tiene 3 cupos en clase Económica.`,
    );
    // La otra clase sí alcanza.
    const ok = await cotizar({
      pasajeros: 3,
      vuelos: [{ codigo: v.codigo, clase: 'PRIMERA' }],
    });
    expect(ok.status).toBe(200);
  });

  describe('límite de 5 tiquetes (J3)', () => {
    it('3 reservados + 3 nuevos: 409 LIMITE_TIQUETES con cuántos quedan', async () => {
      const v = await crearVuelo(ds);
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: [
          { clase: Clase.ECONOMICA },
          { clase: Clase.ECONOMICA },
          { clase: Clase.ECONOMICA },
        ],
      });
      const r = await cotizar({
        pasajeros: 3,
        vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }],
      });
      expect(r.status).toBe(409);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('LIMITE_TIQUETES');
      expect(e.mensaje).toBe(
        `Superas el límite de 5 tiquetes. Ya tienes 3 tiquetes reservados en el vuelo ${v.codigo}. Solo puedes reservar 2 más.`,
      );
      const dos = await cotizar({
        pasajeros: 2,
        vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }],
      });
      expect(dos.status).toBe(200);
    });

    it('con 5 reservados el mensaje dice que no puede reservar más', async () => {
      const v = await crearVuelo(ds);
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: Array.from({ length: 5 }, () => ({ clase: Clase.PRIMERA })),
      });
      const r = await cotizar({
        pasajeros: 1,
        vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).mensaje).toBe(
        `No puedes reservar más tiquetes en el vuelo ${v.codigo}.`,
      );
    });

    it('las vencidas, canceladas y pagadas no cuentan, ni las de otro cliente', async () => {
      const v = await crearVuelo(ds);
      const otro = await crearCuenta(ds);
      const cinco = Array.from({ length: 5 }, () => ({
        clase: Clase.ECONOMICA,
      }));
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(-1),
        tiquetes: cinco,
      });
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.CANCELADA,
        tiquetes: cinco,
      });
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: cinco,
      });
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: otro.id,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(5),
        tiquetes: cinco,
      });
      const r = await cotizar({
        pasajeros: 5,
        vuelos: [{ codigo: v.codigo, clase: 'PRIMERA' }],
      });
      expect(r.status).toBe(200);
    });

    it('el límite vale por vuelo: en ida y vuelta el segundo vuelo se comprueba aparte', async () => {
      const ida = await crearVuelo(ds);
      const vuelta = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Pereira',
        salida: enDias(4),
      });
      await crearReserva(ds, {
        codigoVuelo: vuelta.codigo,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: Array.from({ length: 4 }, () => ({ clase: Clase.ECONOMICA })),
      });
      const r = await cotizar({
        pasajeros: 2,
        vuelos: [
          { codigo: ida.codigo, clase: 'ECONOMICA' },
          { codigo: vuelta.codigo, clase: 'ECONOMICA' },
        ],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).mensaje).toContain(
        `vuelo ${vuelta.codigo}`,
      );
    });
  });

  describe('acceso (K7) y validación', () => {
    it('403 PROHIBIDO para el administrador y para root', async () => {
      const v = await crearVuelo(ds);
      const cuerpo = {
        pasajeros: 1,
        vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }],
      };
      for (const tipo of [TipoUsuario.ADMINISTRADOR, TipoUsuario.ROOT]) {
        const cuenta = await crearCuenta(ds, {
          tipo,
          datosPersonales: true,
          usuario: tipo === TipoUsuario.ROOT ? 'root' : undefined,
        });
        const r = await cotizar(cuerpo, firmarToken(cuenta.id));
        expect(r.status).toBe(403);
        expect((r.body as CuerpoError).codigo).toBe('PROHIBIDO');
      }
    });

    it('401 sin sesión', async () => {
      const r = await cotizar(
        { pasajeros: 1, vuelos: [{ codigo: 1, clase: 'ECONOMICA' }] },
        null,
      );
      expect(r.status).toBe(401);
    });

    it('400 VALIDACION por campo', async () => {
      const r = await cotizar({
        pasajeros: 0,
        vuelos: [{ codigo: 1, clase: 'LUJO' }],
      });
      expect(r.status).toBe(400);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('VALIDACION');
      expect((e.errores ?? []).map((x) => x.campo).sort()).toEqual([
        'pasajeros',
        'vuelos.0.clase',
      ]);
    });

    it('no crea ninguna fila (solo consulta)', async () => {
      const v = await crearVuelo(ds);
      await cotizar({
        pasajeros: 2,
        vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }],
      });
      const n: { n: string }[] = await ds.query(
        `SELECT count(*)::text AS n FROM reserva`,
      );
      expect(n[0].n).toBe('0');
    });
  });
});
