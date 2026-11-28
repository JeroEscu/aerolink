import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { hoyEnColombia } from '../src/common/validaciones/fecha-nacimiento';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearTarjeta,
  crearPromocion,
  crearReserva,
  crearViajero,
  crearVuelo,
  resolverTiquetes,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { nacidoHaceAnios } from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

interface ItemLista {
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
  fechaVencimiento: string;
  venceHoy: boolean;
}

interface Pagina {
  elementos: ItemLista[];
  total: number;
  pagina: number;
  tamano: number;
}

interface Detalle {
  id: string;
  codigo: string;
  etiqueta: string;
  clase: string;
  pasajeros: number;
  precioTiquete: string;
  porcentajeDescuento: number;
  total: string;
  fechaCancelacion: string | null;
  puedeCancelar: boolean;
  vuelo: { codigo: number; llegada: { zona: string }; duracionMinutos: number };
  viajeros: {
    nombres: string;
    apellidos: string;
    tipoDocumento: string;
    documento: string;
  }[];
}

describe('Reservas: Mis viajes, lista y detalle (e2e, HU-15 R5)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let idCliente: string;
  let token: string;
  let vueloId: number;

  const http = () => request(app.getHttpServer());
  const get = (ruta: string, tk: string | null = token) => {
    const r = http().get(ruta);
    if (tk) {
      r.set('Authorization', `Bearer ${tk}`);
    }
    return r;
  };

  /** Crea una reserva del cliente con un tiquete por elemento de `clases`. */
  const reservar = async (
    estado: EstadoReserva,
    opciones: {
      vencimiento?: Date;
      clases?: Clase[];
      precio?: number;
      porcentaje?: number;
      cliente?: string;
      codigoVuelo?: number;
      creada?: Date;
    } = {},
  ) => {
    const r = await crearReserva(ds, {
      codigoVuelo: opciones.codigoVuelo ?? vueloId,
      idCliente: opciones.cliente ?? idCliente,
      estado,
      fechaVencimiento:
        estado === EstadoReserva.RESERVADA
          ? (opciones.vencimiento ?? enHoras(10))
          : undefined,
      tiquetes: (opciones.clases ?? [Clase.ECONOMICA]).map((clase) => ({
        clase,
        precioPagado: opciones.precio ?? 100000,
        porcentajeDescuento: opciones.porcentaje ?? 0,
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

  describe('GET /api/reservas', () => {
    it('R5.2: lista solo las RESERVADA vigentes del cliente, de la más reciente a la más antigua', async () => {
      const antigua = await reservar(EstadoReserva.RESERVADA, {
        creada: enHoras(-5),
      });
      const reciente = await reservar(EstadoReserva.RESERVADA, {
        creada: enHoras(-1),
        clases: [Clase.PRIMERA, Clase.PRIMERA],
        precio: 250000,
      });
      // Todo lo demás no aparece.
      await reservar(EstadoReserva.RESERVADA, { vencimiento: enHoras(-1) });
      await reservar(EstadoReserva.VENCIDA);
      await reservar(EstadoReserva.CANCELADA);
      await reservar(EstadoReserva.PAGADA);
      await reservar(EstadoReserva.EN_CARRITO);
      const otro = await crearCuenta(ds);
      await reservar(EstadoReserva.RESERVADA, { cliente: otro.id });

      const r = await get('/api/reservas');
      expect(r.status).toBe(200);
      const p = r.body as Pagina;
      expect(p.total).toBe(2);
      expect(p.pagina).toBe(1);
      expect(p.tamano).toBe(10);
      expect(p.elementos.map((e) => e.codigo)).toEqual([
        reciente.codigo,
        antigua.codigo,
      ]);
      expect(p.elementos[0]).toMatchObject({
        id: reciente.id,
        clase: 'PRIMERA',
        pasajeros: 2,
        total: '500000',
        vuelo: {
          codigo: vueloId,
          origen: 'Pereira',
          destino: 'Bogotá',
          salida: { zona: 'UTC-5' },
        },
      });
      expect(
        new Date(p.elementos[0].fechaVencimiento).getTime(),
      ).toBeGreaterThan(Date.now());
    });

    it('R5.4: con 12 reservas, la página 1 trae 10 y la 2 trae 2; el total es 12', async () => {
      const base = Date.now();
      for (let i = 0; i < 12; i++) {
        await reservar(EstadoReserva.RESERVADA, {
          creada: new Date(base - i * 60_000),
        });
      }
      const uno = (await get('/api/reservas?pagina=1')).body as Pagina;
      const dos = (await get('/api/reservas?pagina=2')).body as Pagina;
      expect(uno.elementos).toHaveLength(10);
      expect(dos.elementos).toHaveLength(2);
      expect(uno.total).toBe(12);
      expect(dos.total).toBe(12);
      expect(dos.pagina).toBe(2);
      const ids = [...uno.elementos, ...dos.elementos].map((e) => e.id);
      expect(new Set(ids).size).toBe(12);
    });

    it('una página que pasa de la última devuelve elementos vacíos con el total', async () => {
      await reservar(EstadoReserva.RESERVADA);
      const p = (await get('/api/reservas?pagina=5')).body as Pagina;
      expect(p.elementos).toEqual([]);
      expect(p.total).toBe(1);
      expect(p.pagina).toBe(5);
    });

    it('R5.5: un cliente sin reservas vigentes recibe la lista vacía', async () => {
      const p = (await get('/api/reservas')).body as Pagina;
      expect(p).toEqual({ elementos: [], total: 0, pagina: 1, tamano: 10 });
    });

    it('una página inválida es 400', async () => {
      for (const pagina of ['0', 'x', '-1']) {
        const r = await get(`/api/reservas?pagina=${pagina}`);
        expect(r.status).toBe(400);
        expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
      }
    });

    it('R5.3: venceHoy es verdadero si el plazo cae en el día de Colombia de hoy', async () => {
      const hoy = hoyEnColombia();
      const manana = new Date(
        new Date(`${hoy}T12:00:00-05:00`).getTime() + 24 * HORA_MS,
      )
        .toISOString()
        .slice(0, 10);
      const venceHoy = await reservar(EstadoReserva.RESERVADA, {
        vencimiento: new Date(`${hoy}T23:59:59-05:00`),
        creada: enHoras(-1),
      });
      const venceManana = await reservar(EstadoReserva.RESERVADA, {
        vencimiento: new Date(`${manana}T00:00:00-05:00`),
        creada: enHoras(-2),
      });
      const p = (await get('/api/reservas')).body as Pagina;
      const porCodigo = new Map(p.elementos.map((e) => [e.codigo, e.venceHoy]));
      expect(porCodigo.get(venceHoy.codigo)).toBe(true);
      expect(porCodigo.get(venceManana.codigo)).toBe(false);
    });

    it('no incluye en el total reservas vencidas aunque la tarea no haya corrido', async () => {
      await reservar(EstadoReserva.RESERVADA, { vencimiento: enHoras(-0.01) });
      const p = (await get('/api/reservas')).body as Pagina;
      expect(p.total).toBe(0);
    });
  });

  describe('GET /api/reservas/:id', () => {
    it('R5.6: una RESERVADA vigente con vuelo, viajeros, precio congelado y total', async () => {
      await crearPromocion(ds, vueloId, 50); // el precio de la reserva no cambia (J10)
      const v1 = await crearViajero(ds, {
        tipoDocumento: 'PASAPORTE',
        documento: 'AB123456',
        nombres: 'Luis',
        apellidos: 'Gómez',
      });
      const v2 = await crearViajero(ds, {
        tipoDocumento: 'CEDULA_CIUDADANIA',
        documento: '12345678',
        nombres: 'Ana',
        apellidos: 'Pérez',
      });
      const { id, codigo } = await crearReserva(ds, {
        codigoVuelo: vueloId,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: [
          {
            clase: Clase.ECONOMICA,
            precioPagado: 189000,
            porcentajeDescuento: 10,
          },
          {
            clase: Clase.ECONOMICA,
            precioPagado: 189000,
            porcentajeDescuento: 10,
          },
        ],
        idsViajero: [v1, v2],
      });
      const r = await get(`/api/reservas/${id}`);
      expect(r.status).toBe(200);
      const d = r.body as Detalle;
      expect(d).toMatchObject({
        id,
        codigo,
        etiqueta: 'RESERVADA',
        clase: 'ECONOMICA',
        pasajeros: 2,
        precioTiquete: '189000',
        porcentajeDescuento: 10,
        total: '378000',
        fechaCancelacion: null,
        puedeCancelar: true,
      });
      expect(d.vuelo.codigo).toBe(vueloId);
      expect(d.vuelo.llegada.zona).toBe('UTC-5');
      expect(d.vuelo.duracionMinutos).toBeGreaterThan(0);
      // Desde la 022 cada viajero trae el id del tiquete, su silla y el check-in (nulo si no es una compra vigente).
      expect(d.viajeros).toEqual([
        {
          idTiquete: expect.any(String) as string,
          nombres: 'Ana',
          apellidos: 'Pérez',
          tipoDocumento: 'CEDULA_CIUDADANIA',
          documento: '12345678',
          solucion: null,
          silla: null,
          checkin: null,
        },
        {
          idTiquete: expect.any(String) as string,
          nombres: 'Luis',
          apellidos: 'Gómez',
          tipoDocumento: 'PASAPORTE',
          documento: 'AB123456',
          solucion: null,
          silla: null,
          checkin: null,
        },
      ]);
    });

    it('R5.6: VENCIDA (por estado o por fecha) y CANCELADA se ven sin acciones', async () => {
      const guardada = await reservar(EstadoReserva.VENCIDA);
      const perezosa = await reservar(EstadoReserva.RESERVADA, {
        vencimiento: enHoras(-1),
      });
      const cancelada = await reservar(EstadoReserva.CANCELADA);
      const de = async (id: string) =>
        (await get(`/api/reservas/${id}`)).body as Detalle;
      expect(await de(guardada.id)).toMatchObject({
        etiqueta: 'VENCIDA',
        puedeCancelar: false,
      });
      expect(await de(perezosa.id)).toMatchObject({
        etiqueta: 'VENCIDA',
        puedeCancelar: false,
      });
      const c = await de(cancelada.id);
      expect(c).toMatchObject({ etiqueta: 'CANCELADA', puedeCancelar: false });
      expect(c.fechaCancelacion).not.toBeNull();
    });

    it('R5.6, R5.7: EN_CARRITO, ajena e inexistente responden 404 NO_ENCONTRADO', async () => {
      const otro = await crearCuenta(ds);
      const carrito = await reservar(EstadoReserva.EN_CARRITO);
      const ajena = await reservar(EstadoReserva.RESERVADA, {
        cliente: otro.id,
      });
      for (const id of [
        carrito.id,
        ajena.id,
        '00000000-0000-4000-8000-000000000000',
        'no-es-un-uuid',
      ]) {
        const r = await get(`/api/reservas/${id}`);
        expect(r.status).toBe(404);
        const e = r.body as CuerpoError;
        expect(e.codigo).toBe('NO_ENCONTRADO');
        expect(e.mensaje).toBe('No encontramos esa reserva.');
      }
    });
  });

  describe('GET /api/reservas/:id: compras y pago (018, C4, C7)', () => {
    interface DetalleCompra extends Detalle {
      fechaVencimiento: string | null;
      fechaPago: string | null;
      costoTiquete: string;
      precioActualTiquete: string | null;
      puedePagar: boolean;
      movimientos: {
        tipo: string;
        monto: string;
        fecha: string;
        tarjeta: { tipo: string; ultimos4: string };
      }[];
    }
    const detalleDe = async (id: string, tk: string | null = token) =>
      get(`/api/reservas/${id}`, tk);

    it('C7.2: una PAGADA por salir trae movimientos, costo, fecha de pago y sin vencimiento', async () => {
      const tarjeta = await crearTarjeta(ds, idCliente, 500000);
      const v = await crearVuelo(ds, {
        costoEconomica: 210000,
        costoPrimera: 400000,
      });
      const compra = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [
          {
            clase: Clase.ECONOMICA,
            precioPagado: 189000,
            porcentajeDescuento: 10,
          },
          {
            clase: Clase.ECONOMICA,
            precioPagado: 189000,
            porcentajeDescuento: 10,
          },
        ],
        idTarjeta: tarjeta,
      });
      const r = await detalleDe(compra.id);
      expect(r.status).toBe(200);
      const d = r.body as DetalleCompra;
      expect(d).toMatchObject({
        etiqueta: 'PAGADA',
        codigo: compra.codigo,
        total: '378000',
        precioTiquete: '189000',
        costoTiquete: '210000',
        porcentajeDescuento: 10,
        fechaVencimiento: null,
        puedePagar: false,
        puedeCancelar: false,
        precioActualTiquete: null,
      });
      expect(d.fechaPago).not.toBeNull();
      expect(d.movimientos).toHaveLength(1);
      expect(d.movimientos[0]).toMatchObject({
        tipo: 'PAGO',
        monto: '378000',
        tarjeta: { tipo: 'CREDITO' },
      });
      expect(d.movimientos[0].tarjeta.ultimos4).toMatch(/^\d{4}$/);
    });

    it('C7.5: una compra reprogramada muestra el PAGO original de su antecesora', async () => {
      const tarjeta = await crearTarjeta(ds, idCliente, 500000);
      const original = await crearReserva(ds, {
        codigoVuelo: vueloId,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
        idTarjeta: tarjeta,
      });
      const nuevoVuelo = (await crearVuelo(ds)).codigo;
      const derivada = await crearReserva(ds, {
        codigoVuelo: nuevoVuelo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
        idReservaOrigen: original.id,
      });
      const d = (await detalleDe(derivada.id)).body as DetalleCompra;
      expect(d.movimientos.map((m) => [m.tipo, m.monto])).toEqual([
        ['PAGO', '100000'],
      ]);
    });

    it('019 m2: una compra derivada muestra el PAGO de origen y solo sus propios REINTEGRO, no los del origen', async () => {
      const tarjeta = await crearTarjeta(ds, idCliente, 500000);
      const original = await crearReserva(ds, {
        codigoVuelo: vueloId,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }, { clase: Clase.ECONOMICA }],
        idTarjeta: tarjeta,
      });
      // Reintegro del origen (otro viajero), que la derivada no debe mostrar.
      await ds.query(
        `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior, fecha)
         VALUES ($1, $2, 'REINTEGRO', 100000, 500000, now())`,
        [tarjeta, original.id],
      );
      const nuevoVuelo = (await crearVuelo(ds, { salida: enHoras(72) })).codigo;
      const derivada = await crearReserva(ds, {
        codigoVuelo: nuevoVuelo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
        idReservaOrigen: original.id,
      });
      const antes = (await detalleDe(derivada.id)).body as DetalleCompra;
      expect(antes.movimientos.map((m) => [m.tipo, m.monto])).toEqual([
        ['PAGO', '200000'],
      ]);

      const cancelada = await http()
        .post(`/api/compras/${derivada.id}/cancelacion`)
        .set('Authorization', `Bearer ${token}`);
      expect(cancelada.status).toBe(200);
      const despues = (await detalleDe(derivada.id)).body as DetalleCompra & {
        cancelacionCliente: { monto: string } | null;
      };
      expect(despues.movimientos.map((m) => [m.tipo, m.monto])).toEqual([
        ['PAGO', '200000'],
        ['REINTEGRO', '100000'],
      ]);
      expect(despues.cancelacionCliente?.monto).toBe('100000');
    });

    it('019 H2.4: una PAGADA de un vuelo realizado o cancelado ya no da 404: se ve como REALIZADA o CANCELADA_AEROLINEA, sin acciones', async () => {
      const tarjeta = await crearTarjeta(ds, idCliente, 500000);
      const realizado = await crearVuelo(ds, { salida: enHoras(-5) });
      const cancelado = await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO });
      const esperadas: [number, string, string[]][] = [
        [realizado.codigo, 'REALIZADA', ['PAGO']],
        // Con la solución del comprador (020); sin ella sería pendiente de solución.
        [cancelado.codigo, 'CANCELADA_AEROLINEA', ['PAGO', 'REINTEGRO']],
      ];
      for (const [codigoVuelo, etiqueta, movimientos] of esperadas) {
        const c = await crearReserva(ds, {
          codigoVuelo,
          idCliente,
          estado: EstadoReserva.PAGADA,
          idTarjeta: tarjeta,
          tiquetes: [{ clase: Clase.ECONOMICA }],
        });
        if (etiqueta === 'CANCELADA_AEROLINEA') {
          await resolverTiquetes(ds, c.id, { tipo: 'REINTEGRAR' });
        }
        const r = await detalleDe(c.id);
        expect(r.status).toBe(200);
        const d = r.body as DetalleCompra;
        expect(d).toMatchObject({
          etiqueta,
          esCompra: true,
          puedeCancelar: false,
          puedePagar: false,
          cancelacionCompra: null,
          cancelacionCliente: null,
          origen: null,
        });
        expect(d.movimientos.map((m) => m.tipo)).toEqual(movimientos);
      }
    });

    it('C7.4: una PAGADA ajena responde 404 «No encontramos esa reserva.»', async () => {
      const otro = await crearCuenta(ds);
      const c = await crearReserva(ds, {
        codigoVuelo: vueloId,
        idCliente: otro.id,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const r = await detalleDe(c.id);
      expect(r.status).toBe(404);
      expect((r.body as CuerpoError).mensaje).toBe(
        'No encontramos esa reserva.',
      );
    });

    it('C7.5: una RESERVADA vigente puede pagarse y trae el precio de hoy aunque el congelado sea otro', async () => {
      const v = await crearVuelo(ds, {
        costoEconomica: 200000,
        costoPrimera: 400000,
      });
      await crearPromocion(ds, v.codigo, 25);
      const res = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: [{ clase: Clase.ECONOMICA, precioPagado: 200000 }],
      });
      const d = (await detalleDe(res.id)).body as DetalleCompra;
      expect(d).toMatchObject({
        etiqueta: 'RESERVADA',
        puedePagar: true,
        puedeCancelar: true,
        precioTiquete: '200000',
        precioActualTiquete: '150000',
        costoTiquete: '200000',
        fechaPago: null,
        movimientos: [],
      });
      expect(d.fechaVencimiento).not.toBeNull();
    });

    it('una VENCIDA o CANCELADA no se puede pagar', async () => {
      for (const estado of [EstadoReserva.VENCIDA, EstadoReserva.CANCELADA]) {
        const res = await reservar(estado);
        const d = (await detalleDe(res.id)).body as DetalleCompra;
        expect(d.puedePagar).toBe(false);
        expect(d.precioActualTiquete).toBeNull();
      }
    });
  });

  describe('GET /api/reservas/:id: vista previa de cancelar compra (HU-18)', () => {
    interface Vista {
      esCompra: boolean;
      cancelacionCompra: {
        cancelable: boolean;
        motivoNoCancelable: string | null;
        reintegroPrevisto: {
          monto: string;
          tarjeta: { tipo: string; ultimos4: string };
        } | null;
      } | null;
    }
    const vistaDe = async (id: string) => {
      const r = await get(`/api/reservas/${id}`);
      expect(r.status).toBe(200);
      return r.body as Vista;
    };
    const ultimos4De = async (idTarjeta: string) => {
      const f: { u: string }[] = await ds.query(
        `SELECT right(numero, 4) AS u FROM tarjeta_simulada WHERE id_tarjeta = $1`,
        [idTarjeta],
      );
      return f[0].u;
    };

    it('H1.2: una PAGADA a 3 días es cancelable y trae el monto y la tarjeta del PAGO', async () => {
      const tarjeta = await crearTarjeta(ds, idCliente, 1_000_000, {
        tipo: 'DEBITO',
      });
      const v = await crearVuelo(ds, { salida: enHoras(72) });
      const compra = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [
          { clase: Clase.ECONOMICA, precioPagado: 189000 },
          { clase: Clase.ECONOMICA, precioPagado: 211000 },
        ],
        idTarjeta: tarjeta,
      });
      const d = await vistaDe(compra.id);
      expect(d.esCompra).toBe(true);
      expect(d.cancelacionCompra).toEqual({
        cancelable: true,
        motivoNoCancelable: null,
        reintegroPrevisto: {
          monto: '400000',
          tarjeta: { tipo: 'DEBITO', ultimos4: await ultimos4De(tarjeta) },
        },
        conCheckin: false,
      });
    });

    it('H1.1: a 40 minutos de la salida no es cancelable y trae el motivo con la hora del origen', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(40 / 60) });
      const compra = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const d = await vistaDe(compra.id);
      expect(d.cancelacionCompra?.cancelable).toBe(false);
      expect(d.cancelacionCompra?.reintegroPrevisto).toBeNull();
      expect(d.cancelacionCompra?.motivoNoCancelable).toMatch(
        /^Solo se puede cancelar hasta 1 hora antes de la salida\. El vuelo sale (hoy|el \d{2}\/\d{2}\/\d{4}) a las \d{2}:\d{2}, en menos de 1 hora\.$/,
      );
      expect(d.cancelacionCompra?.motivoNoCancelable).not.toContain(
        'Si el vuelo ya salió',
      );
    });

    it('H1.5: una compra derivada trae la tarjeta del PAGO de la reserva de origen', async () => {
      const tarjeta = await crearTarjeta(ds, idCliente, 1_000_000);
      const cancelado = await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO });
      const origen = await crearReserva(ds, {
        codigoVuelo: cancelado.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
        idTarjeta: tarjeta,
      });
      const nuevo = await crearVuelo(ds, { salida: enHoras(72) });
      const derivada = await crearReserva(ds, {
        codigoVuelo: nuevo.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
        idReservaOrigen: origen.id,
      });
      const d = await vistaDe(derivada.id);
      expect(d.esCompra).toBe(true);
      expect(d.cancelacionCompra?.reintegroPrevisto).toEqual({
        monto: '100000',
        tarjeta: { tipo: 'CREDITO', ultimos4: await ultimos4De(tarjeta) },
      });
    });

    it('una reserva sin pagar no es compra ni trae vista previa', async () => {
      const r = await reservar(EstadoReserva.RESERVADA);
      const d = await vistaDe(r.id);
      expect(d.esCompra).toBe(false);
      expect(d.cancelacionCompra).toBeNull();
    });
  });

  describe('acceso (K7)', () => {
    it('401 sin sesión y 403 PROHIBIDO para administrador y root', async () => {
      const { id } = await reservar(EstadoReserva.RESERVADA);
      expect((await get('/api/reservas', null)).status).toBe(401);
      expect((await get(`/api/reservas/${id}`, null)).status).toBe(401);
      for (const tipo of [TipoUsuario.ADMINISTRADOR, TipoUsuario.ROOT]) {
        const cuenta = await crearCuenta(ds, {
          tipo,
          datosPersonales: true,
          usuario: tipo === TipoUsuario.ROOT ? 'root' : undefined,
        });
        const tk = firmarToken(cuenta.id);
        for (const ruta of ['/api/reservas', `/api/reservas/${id}`]) {
          const r = await get(ruta, tk);
          expect(r.status).toBe(403);
          expect((r.body as CuerpoError).codigo).toBe('PROHIBIDO');
        }
      }
    });
  });
});
