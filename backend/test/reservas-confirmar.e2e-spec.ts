import { Logger } from '@nestjs/common';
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
const enDias = (d: number) => enHoras(d * 24);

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
  vuelo: { codigo: number; origen: string; destino: string };
  viajeros: { nombres: string; documento: string }[];
}

describe('Reservas: confirmar (e2e, HU-15 R3)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let idCliente: string;
  let correoCliente: string;
  let token: string;

  const confirmar = (
    cuerpo: Record<string, unknown>,
    tk: string | null = token,
  ) => {
    const r = request(app.getHttpServer()).post('/api/reservas');
    if (tk) {
      r.set('Authorization', `Bearer ${tk}`);
    }
    return r.send(cuerpo);
  };

  const pedido = (
    codigo: number,
    clase: 'ECONOMICA' | 'PRIMERA',
    precioTiquete: string,
  ) => ({ codigo, clase, precioTiquete });

  const contar = async (tabla: string): Promise<number> => {
    const n: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM ${tabla}`,
    );
    return Number(n[0].n);
  };

  const ningunaFilaNueva = async () => {
    expect(await contar('reserva')).toBe(0);
    expect(await contar('tiquete')).toBe(0);
    expect(await contar('viajero')).toBe(0);
    expect(correo.correosEnMemoria()).toHaveLength(0);
  };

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

  it('R3.2: crea la reserva RESERVADA con código, tiquetes con el precio con promoción y un viajero por tiquete', async () => {
    const v = await crearVuelo(ds, {
      costoEconomica: 210000,
      costoPrimera: 400000,
    });
    await crearPromocion(ds, v.codigo, 10);
    const antes = Date.now();
    const r = await confirmar({
      vuelos: [pedido(v.codigo, 'ECONOMICA', '189000')],
      viajeros: [viajeroValido(), viajeroValido({ nombres: 'Luis' })],
    });
    expect(r.status).toBe(201);
    const { reservas } = r.body as { reservas: ReservaRespuesta[] };
    expect(reservas).toHaveLength(1);
    const res = reservas[0];
    expect(res.codigo).toMatch(/^R\d{6}$/);
    expect(res).toMatchObject({
      etiqueta: 'RESERVADA',
      clase: 'ECONOMICA',
      pasajeros: 2,
      precioTiquete: '189000',
      porcentajeDescuento: 10,
      total: '378000',
      puedeCancelar: true,
    });
    expect(res.vuelo).toMatchObject({
      codigo: v.codigo,
      origen: 'Pereira',
      destino: 'Bogotá',
    });
    expect(res.viajeros).toHaveLength(2);
    expect(
      Math.abs(
        new Date(res.fechaVencimiento).getTime() - (antes + 24 * HORA_MS),
      ),
    ).toBeLessThan(60_000);

    const filas: {
      estado: string;
      id_cliente: string;
      codigo_vuelo: number;
      fecha_creacion: Date;
      fecha_vencimiento: Date;
    }[] = await ds.query(`SELECT * FROM reserva`);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      estado: 'RESERVADA',
      id_cliente: idCliente,
      codigo_vuelo: v.codigo,
    });
    const tiquetes: {
      clase: string;
      precio: string;
      porcentaje_descuento: number;
      id_silla: string | null;
    }[] = await ds.query(
      `SELECT clase, trunc(precio_pagado)::text AS precio, porcentaje_descuento, id_silla
       FROM tiquete`,
    );
    expect(tiquetes).toHaveLength(2);
    for (const t of tiquetes) {
      expect(t).toEqual({
        clase: 'ECONOMICA',
        precio: '189000',
        porcentaje_descuento: 10,
        id_silla: null,
      });
    }
    expect(await contar('viajero')).toBe(2);
  });

  it('guarda el documento normalizado y el género Otro solo cuando lo es', async () => {
    const v = await crearVuelo(ds);
    const r = await confirmar({
      vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
      viajeros: [
        viajeroValido({
          tipoDocumento: 'PASAPORTE',
          documento: ' ab-123 456 ',
          genero: 'OTRO',
          generoOtro: ' Fluido ',
          correo: 'MAYUS@Correo.co',
        }),
        viajeroValido({ genero: 'MASCULINO', generoOtro: 'ignorado' }),
      ],
    });
    expect(r.status).toBe(201);
    const filas: {
      documento: string;
      genero: string;
      genero_otro: string | null;
      correo: string;
    }[] = await ds.query(
      `SELECT documento, genero, genero_otro, correo FROM viajero ORDER BY genero`,
    );
    expect(filas[0].documento).toMatch(/^[0-9]+$/);
    expect(filas[0]).toMatchObject({ genero: 'MASCULINO', genero_otro: null });
    expect(filas[1]).toEqual({
      documento: 'AB123456',
      genero: 'OTRO',
      genero_otro: 'Fluido',
      correo: 'mayus@correo.co',
    });
  });

  it('B2: viajero.id_cliente se llena si tipo y número coinciden con un cliente', async () => {
    const v = await crearVuelo(ds);
    const dni: { dni: string; tipo_documento: string }[] = await ds.query(
      `SELECT dni, tipo_documento FROM usuario WHERE id_usuario = $1`,
      [idCliente],
    );
    const otroTipo = await crearCuenta(ds);
    const dniOtro: { dni: string }[] = await ds.query(
      `SELECT dni FROM usuario WHERE id_usuario = $1`,
      [otroTipo.id],
    );
    const r = await confirmar({
      vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
      viajeros: [
        viajeroValido({
          tipoDocumento: dni[0].tipo_documento,
          documento: dni[0].dni,
        }),
        // El mismo número que otro cliente pero con otro tipo: no coincide.
        viajeroValido({ tipoDocumento: 'OTRO', documento: dniOtro[0].dni }),
        viajeroValido(),
      ],
    });
    expect(r.status).toBe(201);
    const filas: { documento: string; id_cliente: string | null }[] =
      await ds.query(`SELECT documento, id_cliente FROM viajero`);
    const porDoc = new Map(filas.map((f) => [f.documento, f.id_cliente]));
    expect(porDoc.get(dni[0].dni)).toBe(idCliente);
    expect(porDoc.get(dniOtro[0].dni)).toBeNull();
    expect(filas.filter((f) => f.id_cliente === null)).toHaveLength(2);
  });

  describe('J6, J7: vencimiento', () => {
    it('vuelo nacional que sale en 20 h: salida − 1 h', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(20) });
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
        viajeros: [viajeroValido()],
      });
      expect(r.status).toBe(201);
      const venc = (r.body as { reservas: ReservaRespuesta[] }).reservas[0]
        .fechaVencimiento;
      expect(new Date(venc).getTime()).toBe(v.salida.getTime() - HORA_MS);
    });

    it('vuelo internacional que sale en 26 h: salida − 3 h', async () => {
      const v = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Madrid',
        salida: enHoras(26),
      });
      expect(v.tipo).toBe('INTERNACIONAL');
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
        viajeros: [viajeroValido()],
      });
      expect(r.status).toBe(201);
      const venc = (r.body as { reservas: ReservaRespuesta[] }).reservas[0]
        .fechaVencimiento;
      expect(new Date(venc).getTime()).toBe(v.salida.getTime() - 3 * HORA_MS);
    });

    it('la salida a más de 25 h deja las 24 h completas', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(26) });
      const antes = Date.now();
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
        viajeros: [viajeroValido()],
      });
      const venc = new Date(
        (r.body as { reservas: ReservaRespuesta[] }).reservas[0]
          .fechaVencimiento,
      ).getTime();
      expect(Math.abs(venc - (antes + 24 * HORA_MS))).toBeLessThan(60_000);
    });
  });

  describe('ida y vuelta (J2, B2, X14)', () => {
    it('crea dos reservas independientes, cuatro viajeros para 2 pasajeros y dos correos', async () => {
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
      const r = await confirmar({
        vuelos: [
          pedido(ida.codigo, 'ECONOMICA', '100000'),
          pedido(vuelta.codigo, 'PRIMERA', '250000'),
        ],
        viajeros: [viajeroValido(), viajeroValido()],
      });
      expect(r.status).toBe(201);
      const { reservas } = r.body as { reservas: ReservaRespuesta[] };
      expect(reservas.map((x) => x.vuelo.codigo)).toEqual([
        ida.codigo,
        vuelta.codigo,
      ]);
      expect(reservas.map((x) => x.clase)).toEqual(['ECONOMICA', 'PRIMERA']);
      expect(reservas.map((x) => x.total)).toEqual(['200000', '500000']);
      expect(new Set(reservas.map((x) => x.codigo)).size).toBe(2);
      expect(await contar('reserva')).toBe(2);
      expect(await contar('tiquete')).toBe(4);
      expect(await contar('viajero')).toBe(4);

      await correo.esperarPendientes();
      const correos = correo.correosEnMemoria();
      expect(correos).toHaveLength(2);
      expect(correos.map((c) => c.para)).toEqual([
        correoCliente,
        correoCliente,
      ]);
    });

    it('si el regreso falla no se crea nada, tampoco la ida', async () => {
      const ida = await crearVuelo(ds);
      const vuelta = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Pereira',
        salida: enDias(4),
      });
      const otro = await crearCuenta(ds);
      await ocuparCupos(ds, vuelta.codigo, Clase.ECONOMICA, 125, otro.id);
      const reservasAntes = await contar('reserva');
      const r = await confirmar({
        vuelos: [
          pedido(ida.codigo, 'ECONOMICA', '100000'),
          pedido(vuelta.codigo, 'ECONOMICA', '100000'),
        ],
        viajeros: [viajeroValido()],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('CUPO_INSUFICIENTE');
      expect(await contar('reserva')).toBe(reservasAntes);
      const deIda: { n: string }[] = await ds.query(
        `SELECT count(*)::text AS n FROM reserva WHERE codigo_vuelo = $1`,
        [ida.codigo],
      );
      expect(deIda[0].n).toBe('0');
      // Solo quedan los viajeros del relleno PAGADO de la otra clienta.
      const viajeros: { n: string }[] = await ds.query(
        `SELECT count(*)::text AS n FROM viajero WHERE nombres <> 'Relleno'`,
      );
      expect(viajeros[0].n).toBe('0');
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });
  });

  describe('R3.5: errores que no crean nada', () => {
    it('vuelo agotado en esa clase: 409 CUPO_INSUFICIENTE', async () => {
      const v = await crearVuelo(ds);
      const otro = await crearCuenta(ds);
      await ocuparCupos(ds, v.codigo, Clase.PRIMERA, 25, otro.id);
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'PRIMERA', '200000')],
        viajeros: [viajeroValido()],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('CUPO_INSUFICIENTE');
      expect(await contar('reserva')).toBe(1); // solo la PAGADA del relleno
      expect(correo.correosEnMemoria()).toHaveLength(0);
    });

    it('venta cerrada (salida a 50 min): 409 VUELO_NO_DISPONIBLE', async () => {
      const v = await crearVuelo(ds, {
        salida: new Date(Date.now() + 50 * 60_000),
      });
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
        viajeros: [viajeroValido()],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
      await ningunaFilaNueva();
    });

    it('un código que no existe: 409 VUELO_NO_DISPONIBLE', async () => {
      const r = await confirmar({
        vuelos: [pedido(999999, 'ECONOMICA', '100000')],
        viajeros: [viajeroValido()],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
      await ningunaFilaNueva();
    });

    it('J3: 3 reservados y 3 nuevos: 409 LIMITE_TIQUETES; solo cuentan las vigentes', async () => {
      const v = await crearVuelo(ds);
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(10),
        tiquetes: Array.from({ length: 3 }, () => ({ clase: Clase.ECONOMICA })),
      });
      // Una vencida y una pagada no cuentan para reservar.
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(-2),
        tiquetes: Array.from({ length: 5 }, () => ({ clase: Clase.ECONOMICA })),
      });
      const antes = await contar('reserva');
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
        viajeros: [viajeroValido(), viajeroValido(), viajeroValido()],
      });
      expect(r.status).toBe(409);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('LIMITE_TIQUETES');
      expect(e.mensaje).toContain('Solo puedes reservar 2 más.');
      expect(await contar('reserva')).toBe(antes);

      const ok = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
        viajeros: [viajeroValido(), viajeroValido()],
      });
      expect(ok.status).toBe(201);
    });

    it('J4: un documento con tiquete activo en el vuelo: 409 REGLAS_VIAJEROS en ese viajero', async () => {
      const v = await crearVuelo(ds);
      const otro = await crearCuenta(ds);
      const idViajero = await crearViajero(ds, {
        tipoDocumento: 'CEDULA_CIUDADANIA',
        documento: '99999999',
      });
      await crearReserva(ds, {
        codigoVuelo: v.codigo,
        idCliente: otro.id,
        estado: EstadoReserva.PAGADA,
        tiquetes: [{ clase: Clase.ECONOMICA }],
        idsViajero: [idViajero],
      });
      const reservasAntes = await contar('reserva');
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
        viajeros: [viajeroValido(), viajeroValido({ documento: '99999999' })],
      });
      expect(r.status).toBe(409);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('REGLAS_VIAJEROS');
      expect(e.errores).toEqual([
        {
          campo: 'viajeros.1.documento',
          mensaje: 'Este documento ya tiene un tiquete en este vuelo',
        },
      ]);
      expect(await contar('reserva')).toBe(reservasAntes);
    });

    it('J5: sin adulto: 409 REGLAS_VIAJEROS antes de tocar la base', async () => {
      const v = await crearVuelo(ds);
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
        viajeros: [viajeroValido({ fechaNacimiento: nacidoHaceAnios(12) })],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).errores).toEqual([
        {
          campo: 'viajeros',
          mensaje: 'Debe viajar al menos una persona mayor de edad.',
        },
      ]);
      await ningunaFilaNueva();
    });

    it('documento repetido dentro de la reserva: 400 VALIDACION', async () => {
      const v = await crearVuelo(ds);
      const igual = viajeroValido();
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
        viajeros: [igual, { ...igual }],
      });
      expect(r.status).toBe(400);
      expect((r.body as CuerpoError).errores?.[0].campo).toBe(
        'viajeros.1.documento',
      );
      await ningunaFilaNueva();
    });
  });

  describe('R3.6: edad, acceso y precio', () => {
    it('403 MENOR_DE_EDAD para un cliente menor', async () => {
      const menor = await crearCuenta(ds, {
        fechaNacimiento: nacidoHaceAnios(18, 1),
      });
      const v = await crearVuelo(ds);
      const r = await confirmar(
        {
          vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
          viajeros: [viajeroValido()],
        },
        firmarToken(menor.id),
      );
      expect(r.status).toBe(403);
      expect((r.body as CuerpoError).codigo).toBe('MENOR_DE_EDAD');
      await ningunaFilaNueva();
    });

    it('403 PROHIBIDO para administrador y 401 sin sesión', async () => {
      const v = await crearVuelo(ds);
      const cuerpo = {
        vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
        viajeros: [viajeroValido()],
      };
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      expect((await confirmar(cuerpo, firmarToken(admin.id))).status).toBe(403);
      expect((await confirmar(cuerpo, null)).status).toBe(401);
      await ningunaFilaNueva();
    });

    it('PRECIO_CAMBIADO tras crear una promoción: no crea nada; con el precio nuevo sí', async () => {
      const v = await crearVuelo(ds, {
        costoEconomica: 210000,
        costoPrimera: 400000,
      });
      const viajeros = [viajeroValido()];
      // El cliente vio 210000; luego se crea una promoción del 10 %.
      await crearPromocion(ds, v.codigo, 10);
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '210000')],
        viajeros,
      });
      expect(r.status).toBe(409);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('PRECIO_CAMBIADO');
      expect(e.mensaje).toBe(
        `El precio del vuelo ${v.codigo} cambió. Revisa el total nuevo antes de confirmar.`,
      );
      await ningunaFilaNueva();

      const ok = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '189000')],
        viajeros,
      });
      expect(ok.status).toBe(201);
      const res = (ok.body as { reservas: ReservaRespuesta[] }).reservas[0];
      expect(res.precioTiquete).toBe('189000');
      expect(res.porcentajeDescuento).toBe(10);
    });

    it('PRECIO_CAMBIADO también si la promoción se desactivó', async () => {
      const v = await crearVuelo(ds, {
        costoEconomica: 210000,
        costoPrimera: 400000,
      });
      await crearPromocion(ds, v.codigo, 10, false);
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'ECONOMICA', '189000')],
        viajeros: [viajeroValido()],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('PRECIO_CAMBIADO');
    });
  });

  describe('R3.8: correo (J9, X14)', () => {
    it('uno por reserva, solo al comprador, con el contenido de la reserva', async () => {
      const v = await crearVuelo(ds, {
        costoEconomica: 210000,
        costoPrimera: 400000,
      });
      const r = await confirmar({
        vuelos: [pedido(v.codigo, 'PRIMERA', '400000')],
        viajeros: [
          viajeroValido({
            nombres: 'Ana María',
            apellidos: 'Pérez',
            correo: 'ana.viajera@correo.co',
          }),
          viajeroValido({ nombres: 'Luis', apellidos: 'Gómez' }),
        ],
      });
      expect(r.status).toBe(201);
      const res = (r.body as { reservas: ReservaRespuesta[] }).reservas[0];
      await correo.esperarPendientes();
      const correos = correo.correosEnMemoria();
      expect(correos).toHaveLength(1);
      const c = correos[0];
      expect(c.para).toBe(correoCliente);
      expect(c.asunto).toBe(
        `Tu reserva ${res.codigo} · Vuelo ${v.codigo} Pereira → Bogotá`,
      );
      expect(c.html).toContain(res.codigo);
      expect(c.html).toContain('UTC-5');
      expect(c.html).toContain('Primera clase');
      expect(c.html).toContain('Ana María Pérez');
      expect(c.html).toContain('Luis Gómez');
      expect(c.html).toContain('$ 800.000');
      expect(c.html).toContain('Paga antes del');
      expect(c.html).not.toContain('ana.viajera@correo.co');
    });

    it('si el envío falla, la reserva queda creada', async () => {
      const v = await crearVuelo(ds);
      const enviar = jest.spyOn(correo, 'enviar').mockImplementation(() => {
        throw new Error('fallo de correo');
      });
      const registro = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      try {
        const r = await confirmar({
          vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
          viajeros: [viajeroValido()],
        });
        expect(r.status).toBe(201);
        expect(registro).toHaveBeenCalledTimes(1);
        expect(enviar).toHaveBeenCalledTimes(1);
        expect(await contar('reserva')).toBe(1);
      } finally {
        enviar.mockRestore();
        registro.mockRestore();
      }
    });
  });

  it('el cuerpo con campos de más se rechaza (400)', async () => {
    const v = await crearVuelo(ds);
    const r = await confirmar({
      vuelos: [pedido(v.codigo, 'ECONOMICA', '100000')],
      viajeros: [viajeroValido()],
      total: '1',
    });
    expect(r.status).toBe(400);
    await ningunaFilaNueva();
  });
});
