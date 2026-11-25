import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { TareaReembolsoAutomaticoService } from '../src/vuelos/tarea-reembolso-automatico.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearItemCarrito,
  crearNoticia,
  crearReserva,
  crearTarjeta,
  crearViajero,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { nacidoHaceAnios } from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);
const enDias = (d: number) => enHoras(d * 24);
const ID_INEXISTENTE = '00000000-0000-4000-8000-000000000000';
// Un motivo con «Motivo:» y un salto de línea dentro: debe volver entero (plan §3.1).
const MOTIVO = 'Cierre del aeropuerto.\nMotivo: tormenta eléctrica';

interface Solucion {
  tipo: string;
  fecha: string;
  monto: string | null;
  tarjeta: { tipo: string; ultimos4: string } | null;
  vueloNuevo: {
    codigo: number;
    origen: string;
    destino: string;
    salida: { fecha: string; hora: string };
  } | null;
  compraNueva: { id: string; codigo: string } | null;
}
interface Detalle {
  id: string;
  codigo: string;
  etiqueta: string;
  esCompra: boolean;
  total: string;
  fechaCancelacion: string | null;
  puedeCancelar: boolean;
  puedePagar: boolean;
  viajeros: { nombres: string; solucion: Solucion | null }[];
  movimientos: {
    tipo: string;
    monto: string;
    fecha: string;
    tarjeta: { tipo: string; ultimos4: string };
  }[];
  cancelacionCompra: unknown;
  cancelacionCliente: {
    fecha: string;
    monto: string;
    tarjeta: { tipo: string; ultimos4: string };
  } | null;
  cancelacionAerolinea: { motivo: string | null } | null;
  origen: { id: string; codigo: string } | null;
  solucion: { plazo: string; puedeElegir: boolean } | null;
  reembolsoAutomatico: {
    tipo: string;
    monto: string;
    tarjeta: { tipo: string; ultimos4: string };
    fecha: string | null;
  } | null;
}

/**
 * Detalle de «Mis viajes» en todas sus etiquetas (e2e, HU-19, H2.4 a H2.8):
 * compra realizada, compra cancelada por el cliente, cancelada por la aerolínea
 * con una solución por viajero, derivada con «Viene de…», reserva cancelada por
 * V11 frente a la que canceló el cliente antes, y los 404.
 */
describe('Detalle de reservas y compras en el historial (e2e, HU-19)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tokenAdmin: string;
  let idCliente: string;
  let token: string;
  let tarjeta: string;

  const http = () => request(app.getHttpServer());
  const get = (ruta: string, tk: string | null = token) => {
    const r = http().get(ruta);
    return tk ? r.set('Authorization', `Bearer ${tk}`) : r;
  };
  const detalleDe = async (id: string) => {
    const r = await get(`/api/reservas/${id}`);
    expect(r.status).toBe(200);
    return r.body as Detalle;
  };
  const ultimos4De = async (id = tarjeta): Promise<string> => {
    const f: { u: string }[] = await ds.query(
      `SELECT right(numero, 4) AS u FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [id],
    );
    return f[0].u;
  };
  const cancelarVuelo = (codigo: number) =>
    http()
      .post(`/api/admin/vuelos/${codigo}/fuerza-mayor`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ version: 1, motivo: 'OTRO', otroMotivo: MOTIVO });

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
    const c = await crearCuenta(ds, {
      fechaNacimiento: nacidoHaceAnios(30),
      correo: 'camila@correo.co',
    });
    idCliente = c.id;
    token = firmarToken(c.id);
    tarjeta = await crearTarjeta(ds, idCliente, 10_000_000, { tipo: 'DEBITO' });
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    tokenAdmin = firmarToken(admin.id);
  });

  it('H2.4: una compra realizada se ve «Realizada», con sus viajeros, el total y el PAGO, sin acciones', async () => {
    const v = await crearVuelo(ds, { salida: enHoras(-5) });
    const r = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjeta,
      tiquetes: [
        { clase: Clase.ECONOMICA, precioPagado: 189000 },
        { clase: Clase.ECONOMICA, precioPagado: 189000 },
      ],
    });
    const d = await detalleDe(r.id);
    expect(d).toMatchObject({
      etiqueta: 'REALIZADA',
      esCompra: true,
      total: '378000',
      puedeCancelar: false,
      puedePagar: false,
      cancelacionCompra: null,
      cancelacionCliente: null,
      cancelacionAerolinea: null,
      origen: null,
    });
    expect(d.viajeros).toHaveLength(2);
    expect(d.viajeros.every((x) => x.solucion === null)).toBe(true);
    expect(d.movimientos).toEqual([
      {
        tipo: 'PAGO',
        monto: '378000',
        fecha: expect.any(String) as string,
        tarjeta: { tipo: 'DEBITO', ultimos4: await ultimos4De() },
      },
    ]);
  });

  it('H2.4: una compra cancelada por el cliente se ve «Cancelada» con su nota de reintegro y los movimientos PAGO y REINTEGRO', async () => {
    const v = await crearVuelo(ds, { salida: enHoras(72) });
    const r = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjeta,
      tiquetes: [
        { clase: Clase.ECONOMICA, precioPagado: 100000 },
        { clase: Clase.ECONOMICA, precioPagado: 150000 },
      ],
    });
    const cancel = await http()
      .post(`/api/compras/${r.id}/cancelacion`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancel.status).toBe(200);

    const d = await detalleDe(r.id);
    const u4 = await ultimos4De();
    expect(d).toMatchObject({
      etiqueta: 'CANCELADA',
      esCompra: true,
      puedeCancelar: false,
      puedePagar: false,
      cancelacionCompra: null,
      cancelacionAerolinea: null,
      origen: null,
      cancelacionCliente: {
        monto: '250000',
        tarjeta: { tipo: 'DEBITO', ultimos4: u4 },
      },
    });
    expect(d.fechaCancelacion).not.toBeNull();
    expect(d.cancelacionCliente!.fecha).toBe(d.movimientos[1].fecha);
    expect(d.movimientos.map((m) => [m.tipo, m.monto])).toEqual([
      ['PAGO', '250000'],
      ['REINTEGRO', '250000'],
    ]);
  });

  describe('fuerza mayor de un vuelo con tres viajeros', () => {
    /**
     * Vuelo V con noticia; compra RA (dos viajeros) y compra RB (uno, otra
     * clase), las dos pagadas con la misma tarjeta. En RA, un viajero se
     * reintegra y otro se reubica; RB se reprograma. Además, una RESERVADA vigente
     * (la cancela V11) y una CANCELADA por el cliente antes.
     */
    const montar = async () => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(5),
      });
      await crearNoticia(ds, { codigoVuelo: v.codigo });
      const n1 = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enDias(6),
      });
      const n2 = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Cartagena',
        salida: enDias(7),
      });
      const ana = await crearViajero(ds, { nombres: 'Ana' });
      const luis = await crearViajero(ds, { nombres: 'Luis' });
      const ra = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        idsViajero: [ana, luis],
        tiquetes: [
          { clase: Clase.ECONOMICA, precioPagado: 157250 },
          { clase: Clase.ECONOMICA, precioPagado: 100000 },
        ],
      });
      const rb = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [{ clase: Clase.PRIMERA, precioPagado: 300000 }],
      });
      const sinPagar = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const antes = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.CANCELADA,
        fechaCancelacion: enHoras(-2),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      // El administrador solo cancela (E6); la solución de cada viajero la
      // elige el comprador con el POST de su página (V10).
      const r = await cancelarVuelo(v.codigo);
      expect(r.status).toBe(200);
      const elegir = (id: string, soluciones: unknown[]) =>
        http()
          .post(`/api/reservas/${id}/solucion`)
          .set('Authorization', `Bearer ${token}`)
          .send({ soluciones });
      const sa = await elegir(ra.id, [
        { idTiquete: ra.idsTiquete[0], tipo: 'REINTEGRAR' },
        {
          idTiquete: ra.idsTiquete[1],
          tipo: 'REUBICAR',
          codigoVueloNuevo: n2.codigo,
        },
      ]);
      expect(sa.status).toBe(200);
      const sb = await elegir(rb.id, [
        {
          idTiquete: rb.idsTiquete[0],
          tipo: 'REPROGRAMAR',
          codigoVueloNuevo: n1.codigo,
        },
      ]);
      expect(sb.status).toBe(200);
      return { v, n1, n2, ra, rb, sinPagar, antes };
    };

    it('H2.5: la compra cancelada por la aerolínea trae el motivo y una solución por viajero, sin acciones', async () => {
      const m = await montar();
      const d = await detalleDe(m.ra.id);
      expect(d).toMatchObject({
        etiqueta: 'CANCELADA_AEROLINEA',
        esCompra: true,
        puedeCancelar: false,
        cancelacionCompra: null,
        cancelacionCliente: null,
        origen: null,
        cancelacionAerolinea: { motivo: MOTIVO },
      });
      const porNombre = new Map(d.viajeros.map((x) => [x.nombres, x]));
      expect(porNombre.get('Ana')!.solucion).toEqual({
        tipo: 'REINTEGRAR',
        fecha: expect.any(String) as string,
        monto: '157250',
        tarjeta: { tipo: 'DEBITO', ultimos4: await ultimos4De() },
        vueloNuevo: null,
        compraNueva: null,
      });
      const luis = porNombre.get('Luis')!.solucion!;
      expect(luis).toMatchObject({
        tipo: 'REUBICAR',
        monto: null,
        tarjeta: null,
        vueloNuevo: {
          codigo: m.n2.codigo,
          origen: 'Bogotá',
          destino: 'Cartagena',
        },
      });
      expect(luis.vueloNuevo!.salida.hora).toMatch(/^\d{2}:\d{2}$/);
      expect(luis.compraNueva).not.toBeNull();
      // Movimientos: el PAGO y el REINTEGRO de Ana.
      expect(d.movimientos.map((x) => [x.tipo, x.monto])).toEqual([
        ['PAGO', '257250'],
        ['REINTEGRO', '157250'],
      ]);
    });

    it('H2.5: la reprogramación trae el vuelo nuevo y la compra nueva', async () => {
      const m = await montar();
      const d = await detalleDe(m.rb.id);
      expect(d.etiqueta).toBe('CANCELADA_AEROLINEA');
      const s = d.viajeros[0].solucion!;
      expect(s).toMatchObject({
        tipo: 'REPROGRAMAR',
        vueloNuevo: { codigo: m.n1.codigo },
      });
      expect(s.compraNueva).not.toBeNull();
    });

    it('H2.6: la compra nueva trae «origen», es una compra con PAGADA y su enlace desde la de origen abre su detalle', async () => {
      const m = await montar();
      const origen = await detalleDe(m.ra.id);
      const nueva = origen.viajeros.find((x) => x.nombres === 'Luis')!.solucion!
        .compraNueva!;
      const d = await detalleDe(nueva.id);
      expect(d).toMatchObject({
        id: nueva.id,
        codigo: nueva.codigo,
        etiqueta: 'PAGADA',
        esCompra: true,
        origen: { id: m.ra.id, codigo: m.ra.codigo },
        cancelacionAerolinea: null,
      });
      // Muestra el PAGO original completo, no uno prorrateado (018).
      expect(d.movimientos.map((x) => x.tipo)).toContain('PAGO');
      // Y puede volver a la de origen por el mismo enlace.
      expect((await detalleDe(d.origen!.id)).codigo).toBe(m.ra.codigo);
      // Una compra normal no tiene «origen».
      expect((await detalleDe(m.rb.id)).origen).toBeNull();
    });

    it('H2.7: la reserva sin pagar que cancela V11 trae la nota y el motivo; la que el cliente canceló antes, no', async () => {
      const m = await montar();
      const v11 = await detalleDe(m.sinPagar.id);
      expect(v11).toMatchObject({
        etiqueta: 'CANCELADA',
        esCompra: false,
        puedeCancelar: false,
        puedePagar: false,
        movimientos: [],
        cancelacionCliente: null,
        cancelacionAerolinea: { motivo: MOTIVO },
      });
      const cliente = await detalleDe(m.antes.id);
      expect(cliente).toMatchObject({
        etiqueta: 'CANCELADA',
        esCompra: false,
        cancelacionAerolinea: null,
      });
    });

    it('H2.8: la cancelación de un vuelo sin su noticia deja el motivo en null, sin romper el detalle', async () => {
      const m = await montar();
      await ds.query(
        `DELETE FROM noticia WHERE codigo_vuelo = $1 AND tipo = 'CANCELACION'`,
        [m.v.codigo],
      );
      expect((await detalleDe(m.ra.id)).cancelacionAerolinea).toEqual({
        motivo: null,
      });
      // Sin la noticia no se puede saber si fue V11: no se afirma.
      expect((await detalleDe(m.sinPagar.id)).cancelacionAerolinea).toBeNull();
    });
  });

  describe('pendiente de solución y reembolso automático (020 F6.2 a F6.5)', () => {
    /**
     * Vuelo nacional Bogotá → Medellín que sale dentro de `horas`, con una compra
     * de dos viajeros (uno 157250 y otro 100000) pagada con la tarjeta.
     */
    const preparar = async (horas: number) => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        salida: enHoras(horas),
      });
      await crearNoticia(ds, { codigoVuelo: v.codigo });
      const compra = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        idsViajero: [
          await crearViajero(ds, { nombres: 'Ana' }),
          await crearViajero(ds, { nombres: 'Luis' }),
        ],
        tiquetes: [
          { clase: Clase.ECONOMICA, precioPagado: 157250 },
          { clase: Clase.ECONOMICA, precioPagado: 100000 },
        ],
      });
      return { v, compra };
    };

    it('F6.2: la pendiente trae «Elige tu solución», el plazo (salida menos 1 h), el motivo y los viajeros sin solución', async () => {
      const { v, compra } = await preparar(120);
      expect((await cancelarVuelo(v.codigo)).status).toBe(200);
      const d = await detalleDe(compra.id);
      const filasSalida: { salida: Date }[] = await ds.query(
        `SELECT salida FROM vuelo WHERE codigo_vuelo = $1`,
        [v.codigo],
      );
      const salida = filasSalida[0].salida;
      expect(d).toMatchObject({
        etiqueta: 'ELIGE_SOLUCION',
        esCompra: true,
        puedeCancelar: false,
        puedePagar: false,
        cancelacionCompra: null,
        cancelacionCliente: null,
        reembolsoAutomatico: null,
        cancelacionAerolinea: { motivo: MOTIVO },
        solucion: {
          plazo: new Date(new Date(salida).getTime() - HORA_MS).toISOString(),
          puedeElegir: true,
        },
      });
      expect(d.viajeros.every((x) => x.solucion === null)).toBe(true);
      expect(d.movimientos.map((m) => m.tipo)).toEqual(['PAGO']);
    });

    it('F6.2: el plazo de un vuelo internacional es la salida menos 3 h', async () => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Miami',
        salida: enHoras(120),
      });
      const compra = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        idTarjeta: tarjeta,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      expect((await cancelarVuelo(v.codigo)).status).toBe(200);
      const d = await detalleDe(compra.id);
      const filasSalida: { salida: Date }[] = await ds.query(
        `SELECT salida FROM vuelo WHERE codigo_vuelo = $1`,
        [v.codigo],
      );
      const salida = filasSalida[0].salida;
      expect(d.solucion?.plazo).toBe(
        new Date(new Date(salida).getTime() - 3 * HORA_MS).toISOString(),
      );
    });

    it('F6.5: con el plazo vencido y la tarea sin correr es «Reembolsada automáticamente» EN_PROCESO, sin fecha ni «Elegir solución»', async () => {
      const { v, compra } = await preparar(120);
      expect((await cancelarVuelo(v.codigo)).status).toBe(200);
      // El vuelo cancelado "sale" dentro de 30 min: el plazo (1 h antes) ya pasó.
      await ds.query(
        `UPDATE vuelo SET salida = $2::timestamptz,
                llegada = $2::timestamptz + duracion_minutos * interval '1 minute'
         WHERE codigo_vuelo = $1`,
        [v.codigo, enHoras(0.5)],
      );
      const d = await detalleDe(compra.id);
      expect(d).toMatchObject({
        etiqueta: 'REEMBOLSADA_AUTOMATICAMENTE',
        solucion: null,
        cancelacionAerolinea: { motivo: MOTIVO },
        reembolsoAutomatico: {
          tipo: 'EN_PROCESO',
          monto: '257250',
          tarjeta: { tipo: 'DEBITO', ultimos4: await ultimos4De() },
          fecha: null,
        },
      });
      expect(d.movimientos.map((m) => m.tipo)).toEqual(['PAGO']);
      expect(d.viajeros.every((x) => x.solucion === null)).toBe(true);
    });

    it('F6.4: reembolsada por la tarea es VENCIDO con el monto, la tarjeta, la fecha y un REINTEGRO por viajero', async () => {
      const { v, compra } = await preparar(120);
      expect((await cancelarVuelo(v.codigo)).status).toBe(200);
      const plazo = (await detalleDe(compra.id)).solucion!.plazo;
      const tarea = app.get(TareaReembolsoAutomaticoService);
      expect(
        await tarea.reembolsarVencidas(new Date(Date.parse(plazo) + 60_000)),
      ).toBe(1);

      const d = await detalleDe(compra.id);
      expect(d).toMatchObject({
        etiqueta: 'REEMBOLSADA_AUTOMATICAMENTE',
        solucion: null,
        cancelacionAerolinea: { motivo: MOTIVO },
        reembolsoAutomatico: {
          tipo: 'VENCIDO',
          monto: '257250',
          tarjeta: { tipo: 'DEBITO', ultimos4: await ultimos4De() },
          fecha: expect.any(String) as string,
        },
      });
      expect(d.movimientos.map((m) => [m.tipo, m.monto])).toEqual([
        ['PAGO', '257250'],
        ['REINTEGRO', '157250'],
        ['REINTEGRO', '100000'],
      ]);
      expect(d.viajeros.map((x) => x.solucion?.tipo)).toEqual([
        'REINTEGRAR',
        'REINTEGRAR',
      ]);
    });

    it('F6.4: reembolsada al cancelar sin ventana es SIN_VENTANA, con la fecha de la cancelación', async () => {
      // Sale en 30 min: al cancelar ya pasó el plazo (nacional: 1 h antes).
      const { v, compra } = await preparar(0.5);
      expect((await cancelarVuelo(v.codigo)).status).toBe(200);
      const d = await detalleDe(compra.id);
      expect(d).toMatchObject({
        etiqueta: 'REEMBOLSADA_AUTOMATICAMENTE',
        solucion: null,
        cancelacionAerolinea: { motivo: MOTIVO },
        reembolsoAutomatico: {
          tipo: 'SIN_VENTANA',
          monto: '257250',
          tarjeta: { tipo: 'DEBITO', ultimos4: await ultimos4De() },
          fecha: expect.any(String) as string,
        },
      });
      const noticia: { fecha_publicacion: Date }[] = await ds.query(
        `SELECT fecha_publicacion FROM noticia
         WHERE codigo_vuelo = $1 AND tipo = 'CANCELACION'`,
        [v.codigo],
      );
      expect(d.reembolsoAutomatico!.fecha).toBe(
        new Date(noticia[0].fecha_publicacion).toISOString(),
      );
      expect(d.movimientos.map((m) => m.tipo)).toEqual([
        'PAGO',
        'REINTEGRO',
        'REINTEGRO',
      ]);
    });

    it('la compra resuelta por el comprador no trae solución pendiente ni nota de reembolso automático', async () => {
      const { v, compra } = await preparar(120);
      expect((await cancelarVuelo(v.codigo)).status).toBe(200);
      const r = await http()
        .post(`/api/reservas/${compra.id}/solucion`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          soluciones: compra.idsTiquete.map((idTiquete) => ({
            idTiquete,
            tipo: 'REINTEGRAR',
          })),
        });
      expect(r.status).toBe(200);
      const d = await detalleDe(compra.id);
      expect(d).toMatchObject({
        etiqueta: 'CANCELADA_AEROLINEA',
        solucion: null,
        reembolsoAutomatico: null,
      });
    });
  });

  it('H2.7: una reserva VENCIDA o cancelada por el cliente de un vuelo vivo no trae nota de la aerolínea', async () => {
    const v = await crearVuelo(ds, { salida: enHoras(72) });
    for (const estado of [EstadoReserva.VENCIDA, EstadoReserva.CANCELADA]) {
      const r = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const d = await detalleDe(r.id);
      expect(d.etiqueta).toBe(estado);
      expect(d).toMatchObject({
        esCompra: false,
        movimientos: [],
        cancelacionAerolinea: null,
        cancelacionCliente: null,
        origen: null,
      });
    }
  });

  it('H2.8: EN_CARRITO, ajena, inexistente y un id que no es UUID dan 404 «No encontramos esa reserva.»', async () => {
    const v = await crearVuelo(ds, { salida: enHoras(72) });
    const carrito = await crearItemCarrito(ds, {
      codigoVuelo: v.codigo,
      idCliente,
    });
    const otro = await crearCuenta(ds);
    const ajena = await crearReserva(ds, {
      codigoVuelo: (await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO }))
        .codigo,
      idCliente: otro.id,
      estado: EstadoReserva.PAGADA,
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    for (const id of [carrito, ajena.id, ID_INEXISTENTE, 'no-es-uuid']) {
      const r = await get(`/api/reservas/${id}`);
      expect(r.status).toBe(404);
      expect((r.body as CuerpoError).codigo).toBe('NO_ENCONTRADO');
      expect((r.body as CuerpoError).mensaje).toBe(
        'No encontramos esa reserva.',
      );
    }
  });

  it('K7: 401 sin sesión y 403 para administrador y root', async () => {
    expect((await get(`/api/reservas/${ID_INEXISTENTE}`, null)).status).toBe(
      401,
    );
    expect(
      (await get(`/api/reservas/${ID_INEXISTENTE}`, tokenAdmin)).status,
    ).toBe(403);
  });
});
