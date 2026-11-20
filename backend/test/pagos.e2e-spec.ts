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
  crearTarjeta,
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

interface CompraRespuesta {
  id: string;
  codigo: string;
  etiqueta: string;
  clase: string;
  pasajeros: number;
  precioTiquete: string;
  porcentajeDescuento: number;
  total: string;
  fechaVencimiento: string | null;
  fechaPago: string | null;
  vuelo: { codigo: number };
  movimientos: { tipo: string; monto: string }[];
}

interface PagoRespuesta {
  compras: CompraRespuesta[];
  total: string;
  tarjeta: { tipo: string; ultimos4: string };
}

describe('Pagos: carrito y compra directa (e2e, HU-17 C4 y C6)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let idCliente: string;
  let token: string;
  let tarjeta: string;

  const post = (ruta: string, cuerpo: object, tk: string | null = token) => {
    const r = request(app.getHttpServer()).post(`/api${ruta}`);
    return (tk ? r.set('Authorization', `Bearer ${tk}`) : r).send(cuerpo);
  };
  const item = (
    id: string,
    viajeros: object[],
    precioTiquete = '100000',
  ): object => ({ id, precioTiquete, viajeros });
  const pagarCarrito = (
    items: object[],
    idTarjeta = tarjeta,
    tk: string | null = token,
  ) => post('/pagos/carrito', { idTarjeta, items }, tk);
  const pagarDirecto = (
    vuelos: object[],
    viajeros: object[],
    idTarjeta = tarjeta,
    tk: string | null = token,
  ) => post('/pagos/directo', { idTarjeta, vuelos, viajeros }, tk);
  const pedido = (codigo: number, clase = 'ECONOMICA', precio = '100000') => ({
    codigo,
    clase,
    precioTiquete: precio,
  });

  const saldoDe = async (id = tarjeta): Promise<string> => {
    const f: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [id],
    );
    return f[0].saldo;
  };
  const contar = async (tabla: string): Promise<number> => {
    const n: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM ${tabla}`,
    );
    return Number(n[0].n);
  };
  const pagos = (): Promise<
    { id_reserva: string; monto: string; saldo_posterior: string }[]
  > =>
    ds.query(
      `SELECT id_reserva, trunc(monto)::text AS monto, trunc(saldo_posterior)::text AS saldo_posterior
       FROM movimiento_financiero WHERE tipo = 'PAGO' ORDER BY numero`,
    );
  const nadaCobrado = async (saldoInicial: string) => {
    expect(await saldoDe()).toBe(saldoInicial);
    expect(await pagos()).toHaveLength(0);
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
    token = firmarToken(cliente.id);
    tarjeta = await crearTarjeta(ds, idCliente, 5_000_000);
  });

  describe('POST /api/pagos/carrito', () => {
    it('C4.2: paga dos ítems en la misma fila, con código, fecha de pago, tiquetes, viajeros y un PAGO por reserva con saldos encadenados', async () => {
      const a = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
        costoEconomica: 210000,
        costoPrimera: 400000,
      });
      const b = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
      });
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
      // El orden de los ítems del cuerpo no importa: se paga por código de vuelo ascendente.
      const r = await pagarCarrito([
        item(idB, [viajeroValido()], '200000'),
        item(idA, [viajeroValido(), viajeroValido()], '189000'),
      ]);
      expect(r.status).toBe(201);
      const c = r.body as PagoRespuesta;
      expect(c.total).toBe('578000');
      expect(c.tarjeta).toMatchObject({ tipo: 'CREDITO' });
      expect(c.tarjeta.ultimos4).toMatch(/^\d{4}$/);
      expect(c.compras.map((x) => x.id)).toEqual([idA, idB]);
      expect(c.compras[0]).toMatchObject({
        etiqueta: 'PAGADA',
        pasajeros: 2,
        precioTiquete: '189000',
        porcentajeDescuento: 10,
        total: '378000',
        fechaVencimiento: null,
      });
      expect(c.compras[0].codigo).toMatch(/^R\d{6}$/);
      expect(c.compras[0].fechaPago).not.toBeNull();
      expect(c.compras[0].movimientos).toEqual([
        expect.objectContaining({ tipo: 'PAGO', monto: '378000' }),
      ]);

      const filas: {
        id_reserva: string;
        estado: string;
        codigo_reserva: string | null;
        id_carrito: string | null;
        clase: string | null;
        cantidad_pasajeros: number | null;
        fecha_pago: Date | null;
        fecha_creacion: Date;
      }[] = await ds.query(`SELECT * FROM reserva`);
      expect(filas).toHaveLength(3);
      for (const id of [idA, idB]) {
        const f = filas.find((x) => x.id_reserva === id);
        expect(f).toMatchObject({
          estado: 'PAGADA',
          id_carrito: null,
          clase: null,
          cantidad_pasajeros: null,
        });
        expect(f?.codigo_reserva).toMatch(/^R\d{6}$/);
        expect(
          Math.abs(new Date(f?.fecha_pago as Date).getTime() - antes),
        ).toBeLessThan(60_000);
      }
      expect(filas.find((x) => x.id_reserva === idSobrante)?.estado).toBe(
        'EN_CARRITO',
      );
      expect(await contar('tiquete')).toBe(3);
      expect(await contar('viajero')).toBe(3);

      const movs = await pagos();
      expect(
        movs.map((m) => [m.id_reserva, m.monto, m.saldo_posterior]),
      ).toEqual([
        [idA, '378000', '4622000'],
        [idB, '200000', '4422000'],
      ]);
      expect(await saldoDe()).toBe('4422000');

      const cantidad = await request(app.getHttpServer())
        .get('/api/carrito/cantidad')
        .set('Authorization', `Bearer ${token}`);
      expect(cantidad.body).toEqual({ cantidad: 1 });
    });

    it('C4.2: si un vuelo falla (cupos) no se paga ninguno: ni cobro, ni tiquetes, ni cambio de estado', async () => {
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
      const tiquetesAntes = await contar('tiquete');
      const r = await pagarCarrito([
        item(idA, [viajeroValido()]),
        item(idB, [viajeroValido(), viajeroValido()], '200000'),
      ]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('CUPO_INSUFICIENTE');
      expect(await saldoDe()).toBe('5000000');
      expect(await pagos()).toHaveLength(0);
      expect(await contar('tiquete')).toBe(tiquetesAntes);
      const e: { estado: string }[] = await ds.query(
        `SELECT estado FROM reserva WHERE id_reserva = ANY($1)`,
        [[idA, idB]],
      );
      expect(e.map((x) => x.estado)).toEqual(['EN_CARRITO', 'EN_CARRITO']);
    });

    it('C4.5: saldo insuficiente: 409 con lo que falta y no cambia nada', async () => {
      const pobre = await crearTarjeta(ds, idCliente, 50_000, {
        tipo: 'DEBITO',
      });
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r = await pagarCarrito([item(id, [viajeroValido()])], pobre);
      expect(r.status).toBe(409);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('SALDO_INSUFICIENTE');
      expect(e.mensaje).toMatch(
        /^Tu saldo no alcanza\. Con Débito •••• \d{4} te faltan \$ 50\.000 para pagar\.$/,
      );
      expect(await saldoDe(pobre)).toBe('50000');
      expect(await contar('tiquete')).toBe(0);
      expect(await pagos()).toHaveLength(0);
    });

    it('saldo exacto: se paga y el saldo queda en 0', async () => {
      const justa = await crearTarjeta(ds, idCliente, 100_000);
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r = await pagarCarrito([item(id, [viajeroValido()])], justa);
      expect(r.status).toBe(201);
      expect(await saldoDe(justa)).toBe('0');
    });

    it('C4.6: tarjeta vencida: 409 TARJETA_VENCIDA', async () => {
      const vencida = await crearTarjeta(ds, idCliente, 1_000_000, {
        fechaVencimiento: '2020-01-31',
      });
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r = await pagarCarrito([item(id, [viajeroValido()])], vencida);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('TARJETA_VENCIDA');
      expect((r.body as CuerpoError).mensaje).toMatch(
        /^La tarjeta •••• \d{4} está vencida\. Elige otra tarjeta\.$/,
      );
      expect(await saldoDe(vencida)).toBe('1000000');
    });

    it('C4.6: una tarjeta ajena o inexistente responde 404 y no se toca', async () => {
      const ajena = await crearTarjeta(ds, await otroCliente(), 1_000_000);
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      for (const t of [ajena, ID_INEXISTENTE]) {
        const r = await pagarCarrito([item(id, [viajeroValido()])], t);
        expect(r.status).toBe(404);
        expect((r.body as CuerpoError).codigo).toBe('NO_ENCONTRADO');
      }
      expect(await saldoDe(ajena)).toBe('1000000');
    });

    it('C4.6: el precio cambió: 409 PRECIO_CAMBIADO y no se cobra', async () => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      await crearPromocion(ds, v.codigo, 20);
      const r = await pagarCarrito([item(id, [viajeroValido()], '100000')]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('PRECIO_CAMBIADO');
      await nadaCobrado('5000000');
    });

    it('C4.6, J3: 4 tiquetes pagados y compra 2: 409 LIMITE_TIQUETES con «comprar»', async () => {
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
      const antes = await contar('tiquete');
      const r = await pagarCarrito([
        item(id, [viajeroValido(), viajeroValido()]),
      ]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('LIMITE_TIQUETES');
      expect((r.body as CuerpoError).mensaje).toBe(
        `Superas el límite de 5 tiquetes. Ya tienes 4 tiquetes comprados en el vuelo ${v.codigo}. Solo puedes comprar 1 más.`,
      );
      expect(await contar('tiquete')).toBe(antes);
    });

    it('C4.6, J4: un documento con tiquete activo: REGLAS_VIAJEROS en items.k.viajeros.i.documento', async () => {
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
      const existente = await crearViajero(ds, {
        tipoDocumento: 'CEDULA_CIUDADANIA',
        documento: '555666777',
      });
      await crearReserva(ds, {
        codigoVuelo: b.codigo,
        idCliente: await otroCliente(),
        estado: EstadoReserva.RESERVADA,
        fechaVencimiento: enHoras(5),
        tiquetes: [{ clase: Clase.ECONOMICA }],
        idsViajero: [existente],
      });
      const r = await pagarCarrito([
        item(idA, [viajeroValido()]),
        item(idB, [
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
        'items.1.viajeros.0.documento',
      ]);
      expect(await saldoDe()).toBe('5000000');
      expect(await pagos()).toHaveLength(0);
    });

    it('C4.6: venta cerrada: 409 VUELO_NO_DISPONIBLE y no se cobra', async () => {
      const v = await crearVuelo(ds, { salida: enHoras(0.5) });
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const r = await pagarCarrito([item(id, [viajeroValido()])]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
      await nadaCobrado('5000000');
    });

    it('un ítem ya pagado: 409 ITEM_NO_DISPONIBLE; ajeno o inexistente: 404', async () => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
      });
      const primera = await pagarCarrito([item(id, [viajeroValido()])]);
      expect(primera.status).toBe(201);
      const segunda = await pagarCarrito([item(id, [viajeroValido()])]);
      expect(segunda.status).toBe(409);
      expect((segunda.body as CuerpoError).codigo).toBe('ITEM_NO_DISPONIBLE');
      expect((segunda.body as CuerpoError).mensaje).toBe(
        `El vuelo ${v.codigo} ya no está en tu carrito.`,
      );
      expect(await pagos()).toHaveLength(1);

      const w = await crearVuelo(ds);
      const ajeno = await crearItemCarrito(ds, {
        codigoVuelo: w.codigo,
        idCliente: await otroCliente(),
      });
      for (const extra of [ajeno, ID_INEXISTENTE]) {
        const r = await pagarCarrito([item(extra, [viajeroValido()])]);
        expect(r.status).toBe(404);
      }
    });

    it('los viajeros deben ser tantos como los pasajeros del ítem (400)', async () => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        cantidadPasajeros: 2,
      });
      const r = await pagarCarrito([item(id, [viajeroValido()])]);
      expect(r.status).toBe(400);
      expect((r.body as CuerpoError).errores?.[0].campo).toBe(
        'items.0.viajeros',
      );
      await nadaCobrado('5000000');
    });

    it('sin un adulto o con un documento repetido se rechaza sin tocar la base', async () => {
      const v = await crearVuelo(ds);
      const id = await crearItemCarrito(ds, {
        codigoVuelo: v.codigo,
        idCliente,
        cantidadPasajeros: 2,
      });
      const repetido = viajeroValido();
      const r1 = await pagarCarrito([item(id, [repetido, { ...repetido }])]);
      expect(r1.status).toBe(400);
      expect((r1.body as CuerpoError).errores?.[0].campo).toBe(
        'items.0.viajeros.1.documento',
      );
      const r2 = await pagarCarrito([
        item(id, [
          viajeroValido({ fechaNacimiento: nacidoHaceAnios(5) }),
          viajeroValido({ fechaNacimiento: nacidoHaceAnios(6) }),
        ]),
      ]);
      expect(r2.status).toBe(409);
      expect((r2.body as CuerpoError).codigo).toBe('REGLAS_VIAJEROS');
      await nadaCobrado('5000000');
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
      const r = await pagarCarrito(
        [item(id, [viajeroValido()])],
        tarjeta,
        firmarToken(menor.id),
      );
      expect(r.status).toBe(403);
      expect((r.body as CuerpoError).codigo).toBe('MENOR_DE_EDAD');
      expect((r.body as CuerpoError).mensaje).toBe(
        'Debes ser mayor de edad para pagar.',
      );
    });

    it('400 de validación y accesos 401 y 403', async () => {
      const r = await post('/pagos/carrito', { idTarjeta: 'x', items: [] });
      expect(r.status).toBe(400);
      expect((r.body as CuerpoError).errores?.map((e) => e.campo)).toEqual(
        expect.arrayContaining(['idTarjeta', 'items']),
      );
      const cuerpo = { idTarjeta: tarjeta, items: [] };
      expect((await post('/pagos/carrito', cuerpo, null)).status).toBe(401);
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      expect(
        (await post('/pagos/carrito', cuerpo, firmarToken(admin.id))).status,
      ).toBe(403);
    });
  });

  describe('POST /api/pagos/directo', () => {
    it('C4.3: crea directamente dos reservas PAGADA (sin vencimiento), con códigos, tiquetes, viajeros y un PAGO cada una', async () => {
      const ida = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Medellín',
      });
      const vuelta = await crearVuelo(ds, {
        origen: 'Medellín',
        destino: 'Bogotá',
      });
      const r = await pagarDirecto(
        [pedido(vuelta.codigo, 'PRIMERA', '200000'), pedido(ida.codigo)],
        [viajeroValido(), viajeroValido()],
      );
      expect(r.status).toBe(201);
      const c = r.body as PagoRespuesta;
      expect(c.total).toBe('600000');
      expect(c.compras.map((x) => x.vuelo.codigo)).toEqual(
        [ida.codigo, vuelta.codigo].sort((a, b) => a - b),
      );
      for (const x of c.compras) {
        expect(x).toMatchObject({
          etiqueta: 'PAGADA',
          pasajeros: 2,
          fechaVencimiento: null,
        });
        expect(x.codigo).toMatch(/^R\d{6}$/);
      }
      expect(new Set(c.compras.map((x) => x.codigo)).size).toBe(2);
      const filas: { estado: string; fecha_vencimiento: Date | null }[] =
        await ds.query(`SELECT estado, fecha_vencimiento FROM reserva`);
      expect(filas).toEqual([
        { estado: 'PAGADA', fecha_vencimiento: null },
        { estado: 'PAGADA', fecha_vencimiento: null },
      ]);
      expect(await contar('tiquete')).toBe(4);
      expect(await contar('viajero')).toBe(4);
      expect(await contar('carrito')).toBe(0);
      const movs = await pagos();
      expect(movs).toHaveLength(2);
      expect(movs[1].saldo_posterior).toBe('4400000');
      expect(await saldoDe()).toBe('4400000');
    });

    it('C4.3: si el regreso falla no se crea la ida', async () => {
      const ida = await crearVuelo(ds);
      const vuelta = await crearVuelo(ds, { salida: enHoras(0.5) });
      const r = await pagarDirecto(
        [pedido(ida.codigo), pedido(vuelta.codigo)],
        [viajeroValido()],
      );
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
      expect(await contar('reserva')).toBe(0);
      await nadaCobrado('5000000');
    });

    it('un vuelo que no existe: 409 VUELO_NO_DISPONIBLE', async () => {
      const r = await pagarDirecto([pedido(999999)], [viajeroValido()]);
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('VUELO_NO_DISPONIBLE');
    });

    it('doble envío del mismo cuerpo: el segundo choca con J4 (REGLAS_VIAJEROS) y se paga una vez', async () => {
      const v = await crearVuelo(ds);
      const viajeros = [viajeroValido()];
      const a = await pagarDirecto([pedido(v.codigo)], viajeros);
      expect(a.status).toBe(201);
      const b = await pagarDirecto([pedido(v.codigo)], viajeros);
      expect(b.status).toBe(409);
      expect((b.body as CuerpoError).codigo).toBe('REGLAS_VIAJEROS');
      expect((b.body as CuerpoError).errores?.[0].campo).toBe(
        'viajeros.0.documento',
      );
      expect(await pagos()).toHaveLength(1);
      expect(await saldoDe()).toBe('4900000');
    });

    it('saldo insuficiente con dos vuelos: no se crea ninguno', async () => {
      const pobre = await crearTarjeta(ds, idCliente, 150_000);
      const a = await crearVuelo(ds);
      const b = await crearVuelo(ds);
      const r = await pagarDirecto(
        [pedido(a.codigo), pedido(b.codigo)],
        [viajeroValido()],
        pobre,
      );
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).codigo).toBe('SALDO_INSUFICIENTE');
      expect((r.body as CuerpoError).mensaje).toContain('$ 50.000');
      expect(await contar('reserva')).toBe(0);
      expect(await saldoDe(pobre)).toBe('150000');
    });

    it('PRECIO_CAMBIADO, sin cupos, límite de comprados y menor de edad', async () => {
      const v = await crearVuelo(ds);
      await crearPromocion(ds, v.codigo, 10);
      const caro = await pagarDirecto([pedido(v.codigo)], [viajeroValido()]);
      expect((caro.body as CuerpoError).codigo).toBe('PRECIO_CAMBIADO');

      const w = await crearVuelo(ds);
      await ocuparCupos(ds, w.codigo, Clase.PRIMERA, 25, await otroCliente());
      const sinCupo = await pagarDirecto(
        [pedido(w.codigo, 'PRIMERA', '200000')],
        [viajeroValido()],
      );
      expect((sinCupo.body as CuerpoError).codigo).toBe('CUPO_INSUFICIENTE');

      const x = await crearVuelo(ds);
      await crearReserva(ds, {
        codigoVuelo: x.codigo,
        idCliente,
        estado: EstadoReserva.PAGADA,
        tiquetes: Array.from({ length: 5 }, () => ({ clase: Clase.ECONOMICA })),
      });
      const limite = await pagarDirecto([pedido(x.codigo)], [viajeroValido()]);
      expect((limite.body as CuerpoError).codigo).toBe('LIMITE_TIQUETES');
      expect((limite.body as CuerpoError).mensaje).toBe(
        `No puedes comprar más tiquetes en el vuelo ${x.codigo}.`,
      );

      const menor = await crearCuenta(ds, {
        fechaNacimiento: nacidoHaceAnios(10),
      });
      const rm = await pagarDirecto(
        [pedido(x.codigo)],
        [viajeroValido()],
        tarjeta,
        firmarToken(menor.id),
      );
      expect(rm.status).toBe(403);
      expect((rm.body as CuerpoError).codigo).toBe('MENOR_DE_EDAD');
      expect(await pagos()).toHaveLength(0);
    });

    it('400 de validación y accesos 401 y 403', async () => {
      const r = await post('/pagos/directo', {
        idTarjeta: tarjeta,
        vuelos: [],
        viajeros: [],
      });
      expect(r.status).toBe(400);
      const cuerpo = { idTarjeta: tarjeta, vuelos: [], viajeros: [] };
      expect((await post('/pagos/directo', cuerpo, null)).status).toBe(401);
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      expect(
        (await post('/pagos/directo', cuerpo, firmarToken(admin.id))).status,
      ).toBe(403);
    });
  });
});
