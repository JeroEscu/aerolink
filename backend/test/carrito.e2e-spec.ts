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
  crearPromocion,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { nacidoHaceAnios, ocuparCupos } from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);
const ID_INEXISTENTE = '00000000-0000-4000-8000-000000000000';

interface ItemRespuesta {
  id: string;
  vuelo: { codigo: number; origen: string; destino: string };
  clase: string;
  pasajeros: number;
  subtotal: string;
  precios: Record<
    string,
    {
      costo: string;
      precio: string;
      porcentajeDescuento: number;
      cupos: number;
    }
  >;
  marca: { motivo: string; mensaje: string } | null;
}

interface CarritoRespuesta {
  items: ItemRespuesta[];
  retirados: {
    codigoVuelo: number;
    motivo: string;
    mensaje: string;
    origen: string;
    destino: string;
  }[];
}

interface FilaItem {
  id_reserva: string;
  codigo_vuelo: number;
  clase: string;
  cantidad_pasajeros: number;
  codigo_reserva: string | null;
  id_carrito: string;
  id_cliente: string;
}

describe('Carrito: agregar, ver, cambiar, quitar y vaciar (e2e, HU-17 C1 y C2)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let idCliente: string;
  let token: string;

  const api = (
    metodo: 'get' | 'post' | 'patch' | 'delete',
    ruta: string,
    tk: string | null = token,
  ) => {
    const r = request(app.getHttpServer())[metodo](`/api${ruta}`);
    return tk ? r.set('Authorization', `Bearer ${tk}`) : r;
  };
  const agregar = (cuerpo: object, tk: string | null = token) =>
    api('post', '/carrito/items', tk).send(cuerpo);
  const ver = (tk: string | null = token) => api('get', '/carrito', tk);

  const contar = async (tabla: string): Promise<number> => {
    const n: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM ${tabla}`,
    );
    return Number(n[0].n);
  };
  const itemsEnCarrito = (): Promise<FilaItem[]> =>
    ds.query(
      `SELECT * FROM reserva WHERE estado = 'EN_CARRITO' ORDER BY fecha_creacion`,
    );
  const adminToken = async () =>
    firmarToken(
      (
        await crearCuenta(ds, {
          tipo: TipoUsuario.ADMINISTRADOR,
          datosPersonales: true,
        })
      ).id,
    );
  const otroCliente = async () =>
    (await crearCuenta(ds, { fechaNacimiento: nacidoHaceAnios(30) })).id;
  const pagada = (codigoVuelo: number, tiquetes: number) =>
    crearReserva(ds, {
      codigoVuelo,
      idCliente,
      estado: EstadoReserva.PAGADA,
      tiquetes: Array.from({ length: tiquetes }, () => ({
        clase: Clase.ECONOMICA,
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
    const cliente = await crearCuenta(ds, {
      fechaNacimiento: nacidoHaceAnios(30),
    });
    idCliente = cliente.id;
    token = firmarToken(cliente.id);
  });

  describe('POST /api/carrito/items (C1)', () => {
    it('C1.2: agrega ida y vuelta como dos ítems EN_CARRITO, sin tiquetes ni código, y crea un solo carrito', async () => {
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
      });
      const vuelta = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
      });
      const r = await agregar({
        pasajeros: 2,
        vuelos: [
          { codigo: ida.codigo, clase: 'ECONOMICA' },
          { codigo: vuelta.codigo, clase: 'PRIMERA' },
        ],
      });
      expect(r.status).toBe(201);
      expect(r.body).toEqual({ cantidad: 2 });

      const filas = await itemsEnCarrito();
      expect(filas).toHaveLength(2);
      // La ida queda antes que el regreso.
      expect(filas[0]).toMatchObject({
        codigo_vuelo: ida.codigo,
        clase: 'ECONOMICA',
        cantidad_pasajeros: 2,
        codigo_reserva: null,
        id_cliente: idCliente,
      });
      expect(filas[1]).toMatchObject({
        codigo_vuelo: vuelta.codigo,
        clase: 'PRIMERA',
        cantidad_pasajeros: 2,
      });
      expect(await contar('tiquete')).toBe(0);
      expect(await contar('viajero')).toBe(0);
      expect(await contar('carrito')).toBe(1);

      const otro = await crearVuelo(ds);
      const r2 = await agregar({
        pasajeros: 1,
        vuelos: [{ codigo: otro.codigo, clase: 'ECONOMICA' }],
      });
      expect(r2.body).toEqual({ cantidad: 3 });
      expect(await contar('carrito')).toBe(1);
      expect(
        new Set((await itemsEnCarrito()).map((f) => f.id_carrito)).size,
      ).toBe(1);
    });

    it('C1.7: un cliente menor de edad sí puede agregar (O4)', async () => {
      const menor = await crearCuenta(ds, {
        fechaNacimiento: nacidoHaceAnios(10),
      });
      const v = await crearVuelo(ds);
      const r = await agregar(
        { pasajeros: 1, vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }] },
        firmarToken(menor.id),
      );
      expect(r.status).toBe(201);
      expect(r.body).toEqual({ cantidad: 1 });
    });

    it('C1.3: un vuelo ya en el carrito: 409 VUELO_EN_CARRITO y no se agrega ninguno del viaje', async () => {
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
      });
      const vuelta = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
      });
      await crearItemCarrito(ds, { codigoVuelo: vuelta.codigo, idCliente });
      const r = await agregar({
        pasajeros: 1,
        vuelos: [
          { codigo: ida.codigo, clase: 'ECONOMICA' },
          { codigo: vuelta.codigo, clase: 'ECONOMICA' },
        ],
      });
      expect(r.status).toBe(409);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('VUELO_EN_CARRITO');
      expect(e.mensaje).toBe(
        `El vuelo ${vuelta.codigo} (Medellín → Bogotá) ya está en tu carrito. No se agregó ningún vuelo de este viaje.`,
      );
      expect(await itemsEnCarrito()).toHaveLength(1);
    });

    it('C1.3: con 10 ítems, 409 CARRITO_LLENO', async () => {
      for (let i = 0; i < 10; i++) {
        const v = await crearVuelo(ds);
        await crearItemCarrito(ds, { codigoVuelo: v.codigo, idCliente });
      }
      const nuevo = await crearVuelo(ds);
      const r = await agregar({
        pasajeros: 1,
        vuelos: [{ codigo: nuevo.codigo, clase: 'ECONOMICA' }],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('CARRITO_LLENO');
      expect((r.body as CuerpoError).mensaje).toBe(
        'Tu carrito ya tiene 10 vuelos. El máximo es de 10. Quita alguno desde el carrito para poder agregar este viaje.',
      );
      expect(await itemsEnCarrito()).toHaveLength(10);
    });

    it('C1.3: con 9 ítems y un viaje de 2 vuelos, CARRITO_LLENO y no se agrega ni uno', async () => {
      for (let i = 0; i < 9; i++) {
        const v = await crearVuelo(ds);
        await crearItemCarrito(ds, { codigoVuelo: v.codigo, idCliente });
      }
      const a = await crearVuelo(ds);
      const b = await crearVuelo(ds);
      const r = await agregar({
        pasajeros: 1,
        vuelos: [
          { codigo: a.codigo, clase: 'ECONOMICA' },
          { codigo: b.codigo, clase: 'ECONOMICA' },
        ],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('CARRITO_LLENO');
      expect(await itemsEnCarrito()).toHaveLength(9);
    });

    it('C1.3: con 9 ítems y un solo vuelo, entra el décimo', async () => {
      for (let i = 0; i < 9; i++) {
        const v = await crearVuelo(ds);
        await crearItemCarrito(ds, { codigoVuelo: v.codigo, idCliente });
      }
      const a = await crearVuelo(ds);
      const r = await agregar({
        pasajeros: 1,
        vuelos: [{ codigo: a.codigo, clase: 'ECONOMICA' }],
      });
      expect(r.status).toBe(201);
      expect(r.body).toEqual({ cantidad: 10 });
    });

    it('C1.3: tiquetes ya comprados (3) y pide 3: LIMITE_TIQUETES dice que solo puede agregar 2', async () => {
      const v = await crearVuelo(ds);
      await pagada(v.codigo, 3);
      const r = await agregar({
        pasajeros: 3,
        vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('LIMITE_TIQUETES');
      expect((r.body as CuerpoError).mensaje).toBe(
        `Superas el límite de 5 tiquetes. Ya tienes 3 tiquetes comprados en el vuelo ${v.codigo}. Solo puedes agregar 2 más.`,
      );
      // Con 2 sí entra (borde exacto).
      const ok = await agregar({
        pasajeros: 2,
        vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }],
      });
      expect(ok.status).toBe(201);
    });

    it('las reservas RESERVADA no cuentan para el límite de comprados', async () => {
      const v = await crearVuelo(ds);
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: Array.from({ length: 5 }, () => ({ clase: Clase.ECONOMICA })),
      });
      const r = await agregar({
        pasajeros: 5,
        vuelos: [{ codigo: v.codigo, clase: 'ECONOMICA' }],
      });
      expect(r.status).toBe(201);
    });

    it('C1.3: venta cerrada: 409 VUELO_NO_DISPONIBLE y el primer vuelo tampoco se agrega', async () => {
      const bueno = await crearVuelo(ds);
      const cerrado = await crearVuelo(ds, { salida: enHoras(0.5) });
      const r = await agregar({
        pasajeros: 1,
        vuelos: [
          { codigo: bueno.codigo, clase: 'ECONOMICA' },
          { codigo: cerrado.codigo, clase: 'ECONOMICA' },
        ],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
      expect(await itemsEnCarrito()).toHaveLength(0);
      expect(await contar('carrito')).toBe(0);
    });

    it('C1.3: sin cupos suficientes en la clase: 409 CUPO_INSUFICIENTE', async () => {
      const v = await crearVuelo(ds);
      await ocuparCupos(ds, v.codigo, Clase.PRIMERA, 24, await otroCliente());
      const r = await agregar({
        pasajeros: 2,
        vuelos: [{ codigo: v.codigo, clase: 'PRIMERA' }],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('CUPO_INSUFICIENTE');
      expect(await itemsEnCarrito()).toHaveLength(0);
    });

    it('un vuelo que no existe: VUELO_NO_DISPONIBLE', async () => {
      const r = await agregar({
        pasajeros: 1,
        vuelos: [{ codigo: 999999, clase: 'ECONOMICA' }],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
    });

    it.each([
      [
        'pasajeros 6',
        { pasajeros: 6, vuelos: [{ codigo: 1, clase: 'ECONOMICA' }] },
      ],
      ['sin vuelos', { pasajeros: 1, vuelos: [] }],
      [
        'vuelos repetidos',
        {
          pasajeros: 1,
          vuelos: [
            { codigo: 1, clase: 'ECONOMICA' },
            { codigo: 1, clase: 'ECONOMICA' },
          ],
        },
      ],
    ])('400 de validación: %s', async (_d, cuerpo) => {
      const r = await agregar(cuerpo);
      expect(r.status).toBe(400);
      expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
    });

    it('C1.7: 401 sin sesión y 403 para administrador y root', async () => {
      const cuerpo = {
        pasajeros: 1,
        vuelos: [{ codigo: 1, clase: 'ECONOMICA' }],
      };
      expect((await agregar(cuerpo, null)).status).toBe(401);
      for (const tipo of [TipoUsuario.ADMINISTRADOR, TipoUsuario.ROOT]) {
        const u = await crearCuenta(ds, { tipo, datosPersonales: true });
        const r = await agregar(cuerpo, firmarToken(u.id));
        expect(r.status).toBe(403);
        expect((r.body as CuerpoError).codigo).toBe('PROHIBIDO');
      }
    });
  });

  describe('GET /api/carrito/cantidad (C10)', () => {
    it('cuenta los ítems del cliente, sin contar los de otros', async () => {
      const a = await crearVuelo(ds);
      const b = await crearVuelo(ds);
      await crearItemCarrito(ds, { codigoVuelo: a.codigo, idCliente });
      await crearItemCarrito(ds, { codigoVuelo: b.codigo, idCliente });
      await crearItemCarrito(ds, {
        codigoVuelo: a.codigo,
        idCliente: await otroCliente(),
      });
      const r = await api('get', '/carrito/cantidad');
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ cantidad: 2 });
    });

    it('sin carrito responde 0 y sin sesión 401', async () => {
      expect((await api('get', '/carrito/cantidad')).body).toEqual({
        cantidad: 0,
      });
      expect((await api('get', '/carrito/cantidad', null)).status).toBe(401);
    });

    it('no revisa ni borra ítems de vuelos que ya no están a la venta', async () => {
      const v = await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO });
      await crearItemCarrito(ds, { codigoVuelo: v.codigo, idCliente });
      expect((await api('get', '/carrito/cantidad')).body).toEqual({
        cantidad: 1,
      });
      expect(await itemsEnCarrito()).toHaveLength(1);
    });
  });

  describe('GET /api/carrito (C2)', () => {
    it('C2.1: sin carrito devuelve listas vacías', async () => {
      const r = await ver();
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ items: [], retirados: [] });
    });

    it('C2.1: devuelve los ítems en orden de creación con precios de las dos clases, subtotal y sin marca', async () => {
      const a = await crearVuelo(ds, {
        costoEconomica: 210000,
        costoPrimera: 400000,
      });
      const b = await crearVuelo(ds, { origen: 'Bogotá', destino: 'Medellín' });
      await crearPromocion(ds, a.codigo, 10);
      const r1 = await agregar({
        pasajeros: 2,
        vuelos: [{ codigo: a.codigo, clase: 'ECONOMICA' }],
      });
      expect(r1.status).toBe(201);
      await agregar({
        pasajeros: 1,
        vuelos: [{ codigo: b.codigo, clase: 'PRIMERA' }],
      });
      const c = (await ver()).body as CarritoRespuesta;
      expect(c.retirados).toEqual([]);
      expect(c.items.map((i) => i.vuelo.codigo)).toEqual([a.codigo, b.codigo]);
      expect(c.items[0]).toMatchObject({
        clase: 'ECONOMICA',
        pasajeros: 2,
        subtotal: '378000',
        marca: null,
      });
      expect(c.items[0].precios).toEqual({
        ECONOMICA: {
          costo: '210000',
          precio: '189000',
          porcentajeDescuento: 10,
          cupos: 125,
        },
        PRIMERA: {
          costo: '400000',
          precio: '360000',
          porcentajeDescuento: 10,
          cupos: 25,
        },
      });
      expect(c.items[1]).toMatchObject({
        clase: 'PRIMERA',
        pasajeros: 1,
        subtotal: '200000',
      });
      expect(c.items[0].vuelo).toMatchObject({
        origen: 'Pereira',
        destino: 'Bogotá',
      });
    });

    it('no muestra los ítems de otro cliente', async () => {
      const v = await crearVuelo(ds);
      await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente: await otroCliente(),
      });
      expect(((await ver()).body as CarritoRespuesta).items).toEqual([]);
    });

    it('C2.3: borra los ítems de vuelos cancelados, realizados o con venta cerrada, los nombra una vez y deja los demás', async () => {
      const bueno = await crearVuelo(ds);
      const cancelado = await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO });
      const salio = await crearVuelo(ds, { salida: enHoras(-3) });
      const cerrado = await crearVuelo(ds, { salida: enHoras(0.5) });
      for (const v of [bueno, cancelado, salio, cerrado]) {
        await crearItemCarrito(ds, { codigoVuelo: v.codigo, idCliente });
      }
      const c = (await ver()).body as CarritoRespuesta;
      expect(c.items.map((i) => i.vuelo.codigo)).toEqual([bueno.codigo]);
      expect(c.retirados.map((x) => [x.codigoVuelo, x.motivo]).sort()).toEqual(
        [
          [cancelado.codigo, 'CANCELADO'],
          [salio.codigo, 'REALIZADO'],
          [cerrado.codigo, 'VENTA_CERRADA'],
        ].sort(),
      );
      const mensajes = Object.fromEntries(
        c.retirados.map((x) => [x.codigoVuelo, x.mensaje]),
      );
      expect(mensajes[cancelado.codigo]).toBe(
        `Vuelo ${cancelado.codigo} (Pereira → Bogotá): fue cancelado.`,
      );
      expect(mensajes[salio.codigo]).toBe(
        `Vuelo ${salio.codigo} (Pereira → Bogotá): ya salió.`,
      );
      expect(mensajes[cerrado.codigo]).toBe(
        `Vuelo ${cerrado.codigo} (Pereira → Bogotá): cerró la venta.`,
      );
      expect(await itemsEnCarrito()).toHaveLength(1);

      const otra = (await ver()).body as CarritoRespuesta;
      expect(otra.retirados).toEqual([]);
      expect(otra.items).toHaveLength(1);
    });

    it('C2.4: marca los ítems sin cupos suficientes o sobre el límite, sin quitarlos', async () => {
      const sinCupo = await crearVuelo(ds);
      await ocuparCupos(
        ds,
        sinCupo.codigo,
        Clase.PRIMERA,
        23,
        await otroCliente(),
      );
      const conLimite = await crearVuelo(ds);
      await pagada(conLimite.codigo, 4);
      const normal = await crearVuelo(ds);
      await crearItemCarrito(ds, {
        codigoVuelo: sinCupo.codigo,
        idCliente,
        clase: Clase.PRIMERA,
        cantidadPasajeros: 3,
      });
      await crearItemCarrito(ds, {
        codigoVuelo: conLimite.codigo,
        idCliente,
        clase: Clase.ECONOMICA,
        cantidadPasajeros: 2,
      });
      await crearItemCarrito(ds, { codigoVuelo: normal.codigo, idCliente });
      const c = (await ver()).body as CarritoRespuesta;
      expect(c.items).toHaveLength(3);
      const porVuelo = Object.fromEntries(
        c.items.map((i) => [i.vuelo.codigo, i]),
      );
      expect(porVuelo[sinCupo.codigo].marca).toEqual({
        motivo: 'CUPO_INSUFICIENTE',
        mensaje:
          'No hay cupos suficientes. En Primera solo quedan 2 cupos y pides 3. Baja los pasajeros o cambia de clase para poder seleccionarlo.',
      });
      expect(porVuelo[conLimite.codigo].marca).toEqual({
        motivo: 'LIMITE_TIQUETES',
        mensaje:
          'Superas el límite de 5 tiquetes. Ya tienes 4 tiquetes en este vuelo y el máximo es de 5. Con 2 pasajeros más superas el límite; baja a 1 para poder seleccionarlo.',
      });
      expect(porVuelo[normal.codigo].marca).toBeNull();
    });

    it('C2.7: el precio es el vigente: una promoción creada después y otra desactivada', async () => {
      const a = await crearVuelo(ds, { costoEconomica: 200000 });
      const b = await crearVuelo(ds, { costoEconomica: 200000 });
      const promoB = await crearPromocion(ds, b.codigo, 50);
      await crearItemCarrito(ds, { codigoVuelo: a.codigo, idCliente });
      await crearItemCarrito(ds, { codigoVuelo: b.codigo, idCliente });
      await crearPromocion(ds, a.codigo, 25);
      await ds.query(
        `UPDATE promocion SET activa = false WHERE id_promocion = $1`,
        [promoB],
      );
      const c = (await ver()).body as CarritoRespuesta;
      const porVuelo = Object.fromEntries(
        c.items.map((i) => [i.vuelo.codigo, i]),
      );
      expect(porVuelo[a.codigo].precios.ECONOMICA).toMatchObject({
        precio: '150000',
        porcentajeDescuento: 25,
      });
      expect(porVuelo[b.codigo].precios.ECONOMICA).toMatchObject({
        precio: '200000',
        porcentajeDescuento: 0,
      });
    });

    it('401 sin sesión y 403 para administrador', async () => {
      expect((await ver(null)).status).toBe(401);
      expect((await ver(await adminToken())).status).toBe(403);
    });
  });

  describe('PATCH /api/carrito/items/:id (N7)', () => {
    const cambiar = (id: string, cuerpo: object, tk: string | null = token) =>
      api('patch', `/carrito/items/${id}`, tk).send(cuerpo);

    it('C2.5: cambia la clase y los pasajeros y devuelve el ítem revisado', async () => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r = await cambiar(id, { clase: 'PRIMERA', pasajeros: 3 });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({
        id,
        clase: 'PRIMERA',
        pasajeros: 3,
        subtotal: '600000',
        marca: null,
      });
      expect(await itemsEnCarrito()).toMatchObject([
        { clase: 'PRIMERA', cantidad_pasajeros: 3 },
      ]);
    });

    it('cambiar solo uno de los dos deja el otro igual', async () => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        clase: Clase.PRIMERA,
        cantidadPasajeros: 2,
      });
      await cambiar(id, { pasajeros: 4 });
      expect(await itemsEnCarrito()).toMatchObject([
        { clase: 'PRIMERA', cantidad_pasajeros: 4 },
      ]);
      await cambiar(id, { clase: 'ECONOMICA' });
      expect(await itemsEnCarrito()).toMatchObject([
        { clase: 'ECONOMICA', cantidad_pasajeros: 4 },
      ]);
    });

    it('C2.5: un ítem marcado vuelve a ser seleccionable al bajar los pasajeros', async () => {
      const v = await crearVuelo(ds);
      await ocuparCupos(ds, v.codigo, Clase.PRIMERA, 23, await otroCliente());
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        clase: Clase.PRIMERA,
        cantidadPasajeros: 3,
      });
      const marcado = (await ver()).body as CarritoRespuesta;
      expect(marcado.items[0].marca?.motivo).toBe('CUPO_INSUFICIENTE');
      const r = await cambiar(id, { pasajeros: 2 });
      expect(r.status).toBe(200);
      expect((r.body as ItemRespuesta).marca).toBeNull();
    });

    it('un cambio que supera el límite se guarda y el ítem queda marcado', async () => {
      const v = await crearVuelo(ds);
      await pagada(v.codigo, 4);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r = await cambiar(id, { pasajeros: 2 });
      expect(r.status).toBe(200);
      expect((r.body as ItemRespuesta).marca?.motivo).toBe('LIMITE_TIQUETES');
    });

    it.each([
      ['0 pasajeros', { pasajeros: 0 }],
      ['6 pasajeros', { pasajeros: 6 }],
      ['clase inválida', { clase: 'LUJO' }],
      ['cuerpo vacío', {}],
    ])('400: %s', async (_d, cuerpo) => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r = await cambiar(id, cuerpo);
      expect(r.status).toBe(400);
      expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
      expect(await itemsEnCarrito()).toMatchObject([
        { clase: 'ECONOMICA', cantidad_pasajeros: 1 },
      ]);
    });

    it('404 para un ítem ajeno, inexistente, ya pagado o un id que no es UUID', async () => {
      const v = await crearVuelo(ds);
      const ajeno = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente: await otroCliente(),
      });
      const comprada = await pagada(v.codigo, 1);
      for (const id of [ajeno, comprada.id, ID_INEXISTENTE, 'no-es-uuid']) {
        const r = await cambiar(id, { pasajeros: 2 });
        expect(r.status).toBe(404);
        expect((r.body as CuerpoError).codigo).toBe('NO_ENCONTRADO');
      }
      const filas: { cantidad_pasajeros: number }[] = await ds.query(
        `SELECT cantidad_pasajeros FROM reserva WHERE id_reserva = $1`,
        [ajeno],
      );
      expect(filas[0].cantidad_pasajeros).toBe(1);
    });

    it('409 VUELO_NO_DISPONIBLE si el vuelo ya no está a la venta y el ítem no cambia', async () => {
      const v = await crearVuelo(ds, { estado: EstadoVuelo.CANCELADO });
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r = await cambiar(id, { pasajeros: 3 });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
      expect(await itemsEnCarrito()).toMatchObject([{ cantidad_pasajeros: 1 }]);
    });

    it('401 sin sesión y 403 para administrador', async () => {
      expect(
        (await cambiar(ID_INEXISTENTE, { pasajeros: 2 }, null)).status,
      ).toBe(401);
      expect(
        (await cambiar(ID_INEXISTENTE, { pasajeros: 2 }, await adminToken()))
          .status,
      ).toBe(403);
    });
  });

  describe('DELETE /api/carrito/items/:id y DELETE /api/carrito (C2.6)', () => {
    it('quita un ítem y deja los demás; la fila carrito se conserva', async () => {
      const a = await crearVuelo(ds);
      const b = await crearVuelo(ds);
      const idA = await crearItemCarrito(ds, {
        codigoVuelo: a.codigo,
        idCliente,
      });
      await crearItemCarrito(ds, { codigoVuelo: b.codigo, idCliente });
      const r = await api('delete', `/carrito/items/${idA}`);
      expect(r.status).toBe(204);
      expect((await itemsEnCarrito()).map((f) => f.codigo_vuelo)).toEqual([
        b.codigo,
      ]);
      expect(await contar('carrito')).toBe(1);
    });

    it('404 si el ítem es ajeno, no existe o ya está pagado; no borra nada', async () => {
      const v = await crearVuelo(ds);
      const ajeno = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente: await otroCliente(),
      });
      const comprada = await pagada(v.codigo, 1);
      for (const id of [ajeno, comprada.id, ID_INEXISTENTE, 'xyz']) {
        expect((await api('delete', `/carrito/items/${id}`)).status).toBe(404);
      }
      expect(await itemsEnCarrito()).toHaveLength(1);
      expect(await contar('reserva')).toBe(2);
    });

    it('vacía todos los ítems del cliente sin tocar el carrito de otro ni las reservas', async () => {
      const a = await crearVuelo(ds);
      const b = await crearVuelo(ds);
      await crearItemCarrito(ds, { codigoVuelo: a.codigo, idCliente });
      await crearItemCarrito(ds, { codigoVuelo: b.codigo, idCliente });
      const otro = await otroCliente();
      await crearItemCarrito(ds, { codigoVuelo: a.codigo, idCliente: otro });
      await crearReserva(ds, {
        codigoVuelo: a.codigo,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const r = await api('delete', '/carrito');
      expect(r.status).toBe(204);
      const filas = await itemsEnCarrito();
      expect(filas).toHaveLength(1);
      expect(filas[0].id_cliente).toBe(otro);
      expect(await contar('carrito')).toBe(2);
      const reservadas: unknown[] = await ds.query(
        `SELECT 1 FROM reserva WHERE estado = 'RESERVADA'`,
      );
      expect(reservadas).toHaveLength(1);
    });

    it('vaciar un carrito vacío o inexistente también responde 204', async () => {
      expect((await api('delete', '/carrito')).status).toBe(204);
      const v = await crearVuelo(ds);
      await crearItemCarrito(ds, { codigoVuelo: v.codigo, idCliente });
      await api('delete', '/carrito');
      expect((await api('delete', '/carrito')).status).toBe(204);
    });

    it('401 sin sesión y 403 para administrador', async () => {
      expect((await api('delete', '/carrito', null)).status).toBe(401);
      expect((await api('delete', '/carrito', await adminToken())).status).toBe(
        403,
      );
    });
  });
});
