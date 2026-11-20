import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CorreoService } from '../src/correo/correo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearItemCarrito,
  crearPromocion,
  crearReserva,
  crearViajero,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import {
  nacidoHaceAnios,
  ocuparCupos,
  viajeroValido,
} from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);
const ID_INEXISTENTE = '00000000-0000-4000-8000-000000000000';

interface ContinuacionRespuesta {
  vuelos: {
    idItem: string;
    codigo: number;
    clase: string;
    pasajeros: number;
    precioTiquete: string;
    porcentajeDescuento: number;
    subtotal: string;
    vencimientoEstimado: string;
  }[];
  total: string;
}

interface ReservaRespuesta {
  id: string;
  codigo: string;
  etiqueta: string;
  clase: string;
  pasajeros: number;
  precioTiquete: string;
  porcentajeDescuento: number;
  total: string;
  fechaVencimiento: string;
  puedeCancelar: boolean;
  vuelo: { codigo: number };
}

describe('Carrito: continuar y reservar desde el carrito (e2e, HU-17 C2.8 y C3)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let idCliente: string;
  let correoCliente: string;
  let token: string;

  const post = (ruta: string, cuerpo: object, tk: string | null = token) => {
    const r = request(app.getHttpServer()).post(`/api${ruta}`);
    return (tk ? r.set('Authorization', `Bearer ${tk}`) : r).send(cuerpo);
  };
  const continuar = (items: string[], tk: string | null = token) =>
    post('/carrito/continuacion', { items }, tk);
  const reservar = (items: object[], tk: string | null = token) =>
    post('/carrito/reservas', { items }, tk);
  const item = (
    id: string,
    viajeros: object[],
    precioTiquete = '100000',
  ): object => ({ id, precioTiquete, viajeros });

  const contar = async (tabla: string): Promise<number> => {
    const n: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM ${tabla}`,
    );
    return Number(n[0].n);
  };
  const estados = async (): Promise<Record<string, string>> => {
    const filas: { id_reserva: string; estado: string }[] = await ds.query(
      `SELECT id_reserva, estado FROM reserva`,
    );
    return Object.fromEntries(filas.map((f) => [f.id_reserva, f.estado]));
  };
  const ningunCambio = async (ids: string[]) => {
    expect(Object.values(await estados())).toEqual(ids.map(() => 'EN_CARRITO'));
    expect(await contar('tiquete')).toBe(0);
    expect(await contar('viajero')).toBe(0);
    await correo.esperarPendientes();
    expect(correo.correosEnMemoria()).toHaveLength(0);
  };
  const otroCliente = async () =>
    (await crearCuenta(ds, { fechaNacimiento: nacidoHaceAnios(30) })).id;

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
    const cliente = await crearCuenta(ds, {
      fechaNacimiento: nacidoHaceAnios(30),
      correo: 'camila@correo.co',
    });
    idCliente = cliente.id;
    correoCliente = cliente.correo;
    token = firmarToken(cliente.id);
  });

  describe('POST /api/carrito/continuacion (C3, C2.8)', () => {
    it('cotiza los ítems elegidos en el orden del carrito con precio vigente, subtotal y total', async () => {
      const a = await crearVuelo(ds, {
        costoEconomica: 210000,
        costoPrimera: 400000,
      });
      const b = await crearVuelo(ds, { origen: 'Bogotá', destino: 'Medellín' });
      const sobrante = await crearVuelo(ds);
      await crearPromocion(ds, a.codigo, 10);
      const idA = await crearItemCarrito(ds, {
        codigoVuelo: a.codigo,
        idCliente,
        cantidadPasajeros: 2,
      });
      const idB = await crearItemCarrito(ds, {
        codigoVuelo: b.codigo,
        idCliente,
        clase: Clase.PRIMERA,
        cantidadPasajeros: 3,
      });
      await crearItemCarrito(ds, { codigoVuelo: sobrante.codigo, idCliente });
      // El orden pedido no cambia el orden del carrito.
      const r = await continuar([idB, idA]);
      expect(r.status).toBe(200);
      const c = r.body as ContinuacionRespuesta;
      expect(c.vuelos.map((v) => v.idItem)).toEqual([idA, idB]);
      expect(c.vuelos[0]).toMatchObject({
        codigo: a.codigo,
        clase: 'ECONOMICA',
        pasajeros: 2,
        precioTiquete: '189000',
        porcentajeDescuento: 10,
        subtotal: '378000',
      });
      expect(c.vuelos[1]).toMatchObject({
        codigo: b.codigo,
        clase: 'PRIMERA',
        pasajeros: 3,
        precioTiquete: '200000',
        subtotal: '600000',
      });
      expect(c.total).toBe('978000');
      const antes = Date.now();
      expect(
        Math.abs(
          new Date(c.vuelos[0].vencimientoEstimado).getTime() -
            (antes + 24 * HORA_MS),
        ),
      ).toBeLessThan(60_000);
      // Sin efectos: sigue todo en el carrito.
      expect(Object.values(await estados())).toEqual([
        'EN_CARRITO',
        'EN_CARRITO',
        'EN_CARRITO',
      ]);
    });

    it('C2.8: un cliente menor de edad recibe 403 MENOR_DE_EDAD', async () => {
      const menor = await crearCuenta(ds, {
        fechaNacimiento: nacidoHaceAnios(10),
      });
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente: menor.id,
      });
      const r = await continuar([id], firmarToken(menor.id));
      expect(r.status).toBe(403);
      expect((r.body as CuerpoError).codigo).toBe('MENOR_DE_EDAD');
      expect((r.body as CuerpoError).mensaje).toBe(
        'Debes ser mayor de edad para continuar con la compra.',
      );
    });

    it('un ítem ajeno o inexistente: 409 ITEM_NO_DISPONIBLE sin decir de quién es', async () => {
      const v = await crearVuelo(ds);
      const propio = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const w = await crearVuelo(ds);
      const ajeno = await crearItemCarrito(ds, {
        codigoVuelo: w.codigo,
        idCliente: await otroCliente(),
      });
      for (const extra of [ajeno, ID_INEXISTENTE]) {
        const r = await continuar([propio, extra]);
        expect(r.status).toBe(409);
        expect((r.body as CuerpoError).codigo).toBe('ITEM_NO_DISPONIBLE');
        expect((r.body as CuerpoError).mensaje).not.toContain(String(w.codigo));
      }
    });

    it('un ítem que ya no está en el carrito (pagado) nombra su vuelo', async () => {
      const v = await crearVuelo(ds);
      const comprada = await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
      });
      const r = await continuar([comprada.id]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('ITEM_NO_DISPONIBLE');
      expect((r.body as CuerpoError).mensaje).toBe(
        `El vuelo ${v.codigo} ya no está en tu carrito.`,
      );
    });

    it('cupos insuficientes: 409 CUPO_INSUFICIENTE', async () => {
      const v = await crearVuelo(ds);
      await ocuparCupos(ds, v.codigo, Clase.PRIMERA, 24, await otroCliente());
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        clase: Clase.PRIMERA,
        cantidadPasajeros: 2,
      });
      const r = await continuar([id]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('CUPO_INSUFICIENTE');
    });

    it('venta cerrada: 409 VUELO_NO_DISPONIBLE', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(0.5) });
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r = await continuar([id]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
    });

    it('J3 de compradas: 4 pagados y pide 2: 409 LIMITE_TIQUETES con «comprar»', async () => {
      const v = await crearVuelo(ds);
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: Array.from({ length: 4 }, () => ({ clase: Clase.ECONOMICA })),
      });
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        cantidadPasajeros: 2,
      });
      const r = await continuar([id]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('LIMITE_TIQUETES');
      expect((r.body as CuerpoError).mensaje).toBe(
        `Superas el límite de 5 tiquetes. Ya tienes 4 tiquetes comprados en el vuelo ${v.codigo}. Solo puedes comprar 1 más.`,
      );
    });

    it('el primer error corta: el ítem del carrito que va primero decide', async () => {
      const cerrado = await crearVuelo(ds, { salida: enHoras(0.5) });
      const sinCupo = await crearVuelo(ds);
      await ocuparCupos(
        ds,
        sinCupo.codigo,
        Clase.PRIMERA,
        25,
        await otroCliente(),
      );
      const idCerrado = await crearItemCarrito(ds, {
        codigoVuelo: cerrado.codigo,
        idCliente,
      });
      const idSinCupo = await crearItemCarrito(ds, {
        codigoVuelo: sinCupo.codigo,
        idCliente,
        clase: Clase.PRIMERA,
      });
      const r = await continuar([idSinCupo, idCerrado]);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
    });

    it.each([
      ['sin ítems', { items: [] }],
      ['ids repetidos', { items: [ID_INEXISTENTE, ID_INEXISTENTE] }],
      ['un id que no es UUID', { items: ['abc'] }],
    ])('400 de validación: %s', async (_d, cuerpo) => {
      const r = await post('/carrito/continuacion', cuerpo);
      expect(r.status).toBe(400);
      expect((r.body as CuerpoError).codigo).toBe('VALIDACION');
    });

    it('401 sin sesión y 403 para administrador', async () => {
      expect((await continuar([ID_INEXISTENTE], null)).status).toBe(401);
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      expect(
        (await continuar([ID_INEXISTENTE], firmarToken(admin.id))).status,
      ).toBe(403);
    });
  });

  describe('POST /api/carrito/reservas (N4, C3.5 a C3.7)', () => {
    it('C3.5: cada ítem elegido pasa a RESERVADA en la misma fila, con código, vencimiento, tiquetes con precio congelado y viajeros; los demás siguen en el carrito', async () => {
      const a = await crearVuelo(ds, {
        costoEconomica: 210000,
        costoPrimera: 400000,
      });
      const b = await crearVuelo(ds, { origen: 'Bogotá', destino: 'Medellín' });
      const sobrante = await crearVuelo(ds);
      await crearPromocion(ds, a.codigo, 10);
      const idA = await crearItemCarrito(ds, {
        codigoVuelo: a.codigo,
        idCliente,
        cantidadPasajeros: 2,
      });
      const idB = await crearItemCarrito(ds, {
        codigoVuelo: b.codigo,
        idCliente,
        clase: Clase.PRIMERA,
      });
      const idSobrante = await crearItemCarrito(ds, {
        codigoVuelo: sobrante.codigo,
        idCliente,
      });
      const antes = Date.now();
      const r = await reservar([
        item(idA, [viajeroValido(), viajeroValido()], '189000'),
        item(idB, [viajeroValido()], '200000'),
      ]);
      expect(r.status).toBe(201);
      const { reservas } = r.body as { reservas: ReservaRespuesta[] };
      expect(reservas.map((x) => x.id)).toEqual([idA, idB]);
      expect(reservas[0]).toMatchObject({
        etiqueta: 'RESERVADA',
        clase: 'ECONOMICA',
        pasajeros: 2,
        precioTiquete: '189000',
        porcentajeDescuento: 10,
        total: '378000',
        puedeCancelar: true,
      });
      expect(reservas[1]).toMatchObject({
        clase: 'PRIMERA',
        pasajeros: 1,
        total: '200000',
      });
      expect(reservas[0].codigo).toMatch(/^R\d{6}$/);
      expect(new Set(reservas.map((x) => x.codigo)).size).toBe(2);

      const filas: {
        id_reserva: string;
        estado: string;
        codigo_reserva: string | null;
        id_carrito: string | null;
        clase: string | null;
        cantidad_pasajeros: number | null;
        fecha_creacion: Date;
        fecha_vencimiento: Date | null;
        id_cliente: string;
      }[] = await ds.query(`SELECT * FROM reserva ORDER BY id_reserva`);
      expect(filas).toHaveLength(3);
      for (const id of [idA, idB]) {
        const f = filas.find((x) => x.id_reserva === id);
        expect(f).toMatchObject({
          estado: 'RESERVADA',
          id_carrito: null,
          clase: null,
          cantidad_pasajeros: null,
          id_cliente: idCliente,
        });
        expect(f?.codigo_reserva).toMatch(/^R\d{6}$/);
        // Nace como reserva ahora (fecha_creacion = ahora) y vence en 24 h.
        expect(
          Math.abs(new Date(f?.fecha_creacion as Date).getTime() - antes),
        ).toBeLessThan(60_000);
        expect(
          Math.abs(
            new Date(f?.fecha_vencimiento as Date).getTime() -
              (antes + 24 * HORA_MS),
          ),
        ).toBeLessThan(60_000);
      }
      expect(filas.find((x) => x.id_reserva === idSobrante)).toMatchObject({
        estado: 'EN_CARRITO',
        codigo_reserva: null,
        fecha_vencimiento: null,
      });

      const tiquetes: {
        id_reserva: string;
        clase: string;
        precio: string;
        porcentaje_descuento: number;
      }[] = await ds.query(
        `SELECT id_reserva, clase, trunc(precio_pagado)::text AS precio, porcentaje_descuento
         FROM tiquete ORDER BY id_reserva`,
      );
      expect(tiquetes).toHaveLength(3);
      expect(tiquetes.filter((t) => t.id_reserva === idA)).toEqual([
        {
          id_reserva: idA,
          clase: 'ECONOMICA',
          precio: '189000',
          porcentaje_descuento: 10,
        },
        {
          id_reserva: idA,
          clase: 'ECONOMICA',
          precio: '189000',
          porcentaje_descuento: 10,
        },
      ]);
      expect(await contar('viajero')).toBe(3);

      // Un correo de reserva por ítem (J9).
      await correo.esperarPendientes();
      const correos = correo.correosEnMemoria();
      expect(correos).toHaveLength(2);
      expect(correos.map((c) => c.para)).toEqual([
        correoCliente,
        correoCliente,
      ]);
      expect(correos[0].asunto).toContain(reservas[0].codigo);
      expect(correos[1].asunto).toContain(reservas[1].codigo);
    });

    it('el vencimiento es el cierre de ventas cuando llega antes que las 24 h (J6)', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(10) });
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r = await reservar([item(id, [viajeroValido()])]);
      expect(r.status).toBe(201);
      const res = (r.body as { reservas: ReservaRespuesta[] }).reservas[0];
      // Nacional: cierra 1 h antes de la salida.
      expect(
        Math.abs(
          new Date(res.fechaVencimiento).getTime() -
            (v.salida.getTime() - HORA_MS),
        ),
      ).toBeLessThan(1_000);
    });

    it('el viajero que es cliente se enlaza por su documento (como al reservar directo)', async () => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r = await reservar([item(id, [viajeroValido()])]);
      expect(r.status).toBe(201);
      expect(await contar('viajero')).toBe(1);
    });

    it('C3.6: si un ítem ya no tiene cupos, ninguno pasa a RESERVADA y no hay correos', async () => {
      const a = await crearVuelo(ds);
      const b = await crearVuelo(ds);
      const idA = await crearItemCarrito(ds, {
        codigoVuelo: a.codigo,
        idCliente,
      });
      const idB = await crearItemCarrito(ds, {
        codigoVuelo: b.codigo,
        idCliente,
        clase: Clase.PRIMERA,
        cantidadPasajeros: 2,
      });
      await ocuparCupos(ds, b.codigo, Clase.PRIMERA, 24, await otroCliente());
      const r = await reservar([
        item(idA, [viajeroValido()]),
        item(idB, [viajeroValido(), viajeroValido()], '200000'),
      ]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('CUPO_INSUFICIENTE');
      const f: { estado: string }[] = await ds.query(
        `SELECT estado FROM reserva WHERE id_reserva = ANY($1)`,
        [[idA, idB]],
      );
      expect(f.map((x) => x.estado)).toEqual(['EN_CARRITO', 'EN_CARRITO']);
      expect(await contar('tiquete')).toBe(24);
      expect(await contar('viajero')).toBe(24);
      await correo.esperarPendientes();
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('C3.6: venta cerrada: 409 VUELO_NO_DISPONIBLE y todo sigue en el carrito', async () => {
      const a = await crearVuelo(ds);
      const cerrado = await crearVuelo(ds, { salida: enHoras(0.5) });
      const idA = await crearItemCarrito(ds, {
        codigoVuelo: a.codigo,
        idCliente,
      });
      const idC = await crearItemCarrito(ds, {
        codigoVuelo: cerrado.codigo,
        idCliente,
      });
      const r = await reservar([
        item(idA, [viajeroValido()]),
        item(idC, [viajeroValido()]),
      ]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
      await ningunCambio([idA, idC]);
    });

    it('C3.6: el precio cambió: 409 PRECIO_CAMBIADO y todo sigue en el carrito', async () => {
      const a = await crearVuelo(ds);
      const b = await crearVuelo(ds);
      const idA = await crearItemCarrito(ds, {
        codigoVuelo: a.codigo,
        idCliente,
      });
      const idB = await crearItemCarrito(ds, {
        codigoVuelo: b.codigo,
        idCliente,
      });
      await crearPromocion(ds, b.codigo, 20);
      const r = await reservar([
        item(idA, [viajeroValido()]),
        item(idB, [viajeroValido()], '100000'),
      ]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('PRECIO_CAMBIADO');
      expect((r.body as CuerpoError).mensaje).toBe(
        `El precio del vuelo ${b.codigo} cambió. Revisa el total nuevo antes de confirmar.`,
      );
      await ningunCambio([idA, idB]);
    });

    it('C3.6, J4: un documento con tiquete activo en ese vuelo: REGLAS_VIAJEROS en items.k.viajeros.i.documento', async () => {
      const a = await crearVuelo(ds);
      const b = await crearVuelo(ds);
      const idA = await crearItemCarrito(ds, {
        codigoVuelo: a.codigo,
        idCliente,
      });
      const idB = await crearItemCarrito(ds, {
        codigoVuelo: b.codigo,
        idCliente,
        cantidadPasajeros: 2,
      });
      // El documento ya tiene un tiquete en el vuelo b (de otro cliente).
      const viajeroExistente = await crearViajero(ds, {
        tipoDocumento: 'CEDULA_CIUDADANIA',
        documento: '555666777',
      });
      await crearReserva(ds, {
        codigoVuelo: b.codigo,
        idCliente: await otroCliente(),
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
        idsViajero: [viajeroExistente],
      });
      const r = await reservar([
        item(idA, [viajeroValido()]),
        item(idB, [
          viajeroValido(),
          viajeroValido({
            tipoDocumento: 'CEDULA_CIUDADANIA',
            documento: '555666777',
          }),
        ]),
      ]);
      expect(r.status).toBe(409);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('REGLAS_VIAJEROS');
      expect(e.errores?.map((x) => x.campo)).toEqual([
        'items.1.viajeros.1.documento',
      ]);
      expect(await contar('viajero')).toBe(1);
      expect(Object.values(await estados()).sort()).toEqual([
        'EN_CARRITO',
        'EN_CARRITO',
        'PAGADA',
      ]);
    });

    it('C3.6, J3 de reservas: 4 tiquetes reservados vigentes y pide 2: LIMITE_TIQUETES', async () => {
      const v = await crearVuelo(ds);
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: Array.from({ length: 4 }, () => ({ clase: Clase.ECONOMICA })),
      });
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        cantidadPasajeros: 2,
      });
      const r = await reservar([item(id, [viajeroValido(), viajeroValido()])]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('LIMITE_TIQUETES');
      expect((r.body as CuerpoError).mensaje).toBe(
        `Superas el límite de 5 tiquetes. Ya tienes 4 tiquetes reservados en el vuelo ${v.codigo}. Solo puedes reservar 1 más.`,
      );
    });

    it('un documento repetido dentro de un ítem: 400 en items.k.viajeros.i.documento, sin tocar la base', async () => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        cantidadPasajeros: 2,
      });
      const repetido = viajeroValido();
      const r = await reservar([item(id, [repetido, { ...repetido }])]);
      expect(r.status).toBe(400);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('VALIDACION');
      expect(e.errores?.map((x) => x.campo)).toEqual([
        'items.0.viajeros.1.documento',
      ]);
      await ningunCambio([id]);
    });

    it('sin un adulto en un ítem: 409 REGLAS_VIAJEROS en items.k.viajeros', async () => {
      const a = await crearVuelo(ds);
      const b = await crearVuelo(ds);
      const idA = await crearItemCarrito(ds, {
        codigoVuelo: a.codigo,
        idCliente,
      });
      const idB = await crearItemCarrito(ds, {
        codigoVuelo: b.codigo,
        idCliente,
      });
      const r = await reservar([
        item(idA, [viajeroValido()]),
        item(idB, [viajeroValido({ fechaNacimiento: nacidoHaceAnios(5) })]),
      ]);
      expect(r.status).toBe(409);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('REGLAS_VIAJEROS');
      expect(e.errores?.map((x) => x.campo)).toEqual(['items.1.viajeros']);
      await ningunCambio([idA, idB]);
    });

    it('si los viajeros no son tantos como los pasajeros del ítem: 400 en items.k.viajeros', async () => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        cantidadPasajeros: 3,
      });
      const r = await reservar([item(id, [viajeroValido()])]);
      expect(r.status).toBe(400);
      expect((r.body as CuerpoError).errores).toEqual([
        {
          campo: 'items.0.viajeros',
          mensaje: 'Registra 3 viajeros, uno por pasajero.',
        },
      ]);
      await ningunCambio([id]);
    });

    it('un ítem ajeno, inexistente o ya reservado: 409 ITEM_NO_DISPONIBLE', async () => {
      const v = await crearVuelo(ds);
      const propio = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const w = await crearVuelo(ds);
      const ajeno = await crearItemCarrito(ds, {
        codigoVuelo: w.codigo,
        idCliente: await otroCliente(),
      });
      for (const extra of [ajeno, ID_INEXISTENTE]) {
        const r = await reservar([
          item(propio, [viajeroValido()]),
          item(extra, [viajeroValido()]),
        ]);
        expect(r.status).toBe(409);
        expect((r.body as CuerpoError).codigo).toBe('ITEM_NO_DISPONIBLE');
      }
      // Reservar dos veces el mismo ítem: la segunda ya no lo encuentra.
      const primera = await reservar([item(propio, [viajeroValido()])]);
      expect(primera.status).toBe(201);
      const segunda = await reservar([item(propio, [viajeroValido()])]);
      expect(segunda.status).toBe(409);
      expect((segunda.body as CuerpoError).codigo).toBe('ITEM_NO_DISPONIBLE');
      expect(await contar('tiquete')).toBe(1);
    });

    it('C2.8: un cliente menor de edad recibe 403 MENOR_DE_EDAD', async () => {
      const menor = await crearCuenta(ds, {
        fechaNacimiento: nacidoHaceAnios(10),
      });
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente: menor.id,
      });
      const r = await reservar(
        [item(id, [viajeroValido()])],
        firmarToken(menor.id),
      );
      expect(r.status).toBe(403);
      expect((r.body as CuerpoError).codigo).toBe('MENOR_DE_EDAD');
      expect(await contar('tiquete')).toBe(0);
    });

    it('400 de validación: precio mal formado y lista vacía', async () => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r1 = await reservar([item(id, [viajeroValido()], '10.5')]);
      expect(r1.status).toBe(400);
      expect((r1.body as CuerpoError).errores?.[0].campo).toBe(
        'items.0.precioTiquete',
      );
      const r2 = await reservar([]);
      expect(r2.status).toBe(400);
    });

    it('C3.7: abandonar el recorrido no deja nada: sin reservar, el carrito queda igual', async () => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      await continuar([id]);
      await ningunCambio([id]);
    });

    it('401 sin sesión y 403 para administrador', async () => {
      const cuerpo = [item(ID_INEXISTENTE, [viajeroValido()])];
      expect((await reservar(cuerpo, null)).status).toBe(401);
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      expect((await reservar(cuerpo, firmarToken(admin.id))).status).toBe(403);
    });
  });
});
