import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { hoyEnColombia } from '../src/common/validaciones/fecha-nacimiento';
import {
  Barrera,
  bloquearFila,
  esperarBloqueados,
} from './utilidades/barrera-bloqueo';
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
import {
  nacidoHaceAnios,
  ocuparCupos,
  viajeroValido,
} from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

interface Respuesta {
  status: number;
  body: { codigo?: string; compras?: unknown[] };
}

/**
 * Concurrencia del pago (PRU-7, K2, W6): cada caso toma una fila con la barrera
 * de la 016 para que las dos transacciones queden esperando de verdad antes de
 * seguir, y comprueba el resultado y los saldos.
 */
describe('Pagos: concurrencia (e2e, PRU-7, K2, W6)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  const peticion = (
    metodo: 'post' | 'delete' | 'get',
    ruta: string,
    token: string,
    cuerpo?: object,
  ): Promise<Respuesta> => {
    const r = request(app.getHttpServer())
      [metodo](`/api${ruta}`)
      .set('Authorization', `Bearer ${token}`);
    // `.then` envía la petición sin esperar su respuesta.
    return (cuerpo ? r.send(cuerpo) : r).then((x) => ({
      status: x.status,
      body: x.body as Respuesta['body'],
    }));
  };

  /**
   * Toma la barrera, lanza las dos peticiones, espera a verlas en espera
   * (`esperadas` sesiones) y suelta. Devuelve las dos respuestas.
   */
  const conBarrera = async (
    barreras: Barrera[],
    lanzar: () => Promise<Respuesta>[],
    esperadas = 2,
  ): Promise<Respuesta[]> => {
    try {
      const pendientes = lanzar();
      await esperarBloqueados(ds, esperadas);
      for (const b of barreras) {
        await b.soltar();
      }
      return await Promise.all(pendientes);
    } finally {
      for (const b of barreras) {
        await b.soltar();
      }
    }
  };
  const barreraVuelo = (codigo: number) =>
    bloquearFila(ds, `SELECT 1 FROM vuelo WHERE codigo_vuelo = $1 FOR UPDATE`, [
      codigo,
    ]);

  const saldoDe = async (id: string): Promise<string> => {
    const f: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [id],
    );
    return f[0].saldo;
  };
  const contarPagos = async (): Promise<number> => {
    const f: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM movimiento_financiero WHERE tipo = 'PAGO'`,
    );
    return Number(f[0].n);
  };
  /** Los `saldo_posterior` de la tarjeta, por `numero`, encadenan y terminan en su saldo. */
  const comprobarCadena = async (idTarjeta: string) => {
    const movs: { tipo: string; monto: string; saldo_posterior: string }[] =
      await ds.query(
        `SELECT tipo, trunc(monto)::text AS monto, trunc(saldo_posterior)::text AS saldo_posterior
         FROM movimiento_financiero WHERE id_tarjeta = $1 ORDER BY numero`,
        [idTarjeta],
      );
    let corriente = 0n;
    for (const m of movs) {
      corriente += m.tipo === 'PAGO' ? -BigInt(m.monto) : BigInt(m.monto);
      expect(m.saldo_posterior).toBe(corriente.toString());
    }
    expect(await saldoDe(idTarjeta)).toBe(corriente.toString());
    return movs;
  };
  const cliente = async () => {
    const c = await crearCuenta(ds, { fechaNacimiento: nacidoHaceAnios(30) });
    return { id: c.id, token: firmarToken(c.id) };
  };
  const cuerpoDirecto = (
    idTarjeta: string,
    codigo: number,
    viajeros: object[] = [viajeroValido()],
  ) => ({
    idTarjeta,
    vuelos: [{ codigo, clase: 'ECONOMICA', precioTiquete: '100000' }],
    viajeros,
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
  });

  it('C9.1: último cupo: un pago del carrito y una compra directa a la vez dan un 201 y un 409 CUPO_INSUFICIENTE, con un solo PAGO y el saldo del perdedor intacto', async () => {
    const v = await crearVuelo(ds);
    await ocuparCupos(ds, v.codigo, Clase.ECONOMICA, 123, (await cliente()).id);
    const a = await cliente();
    const b = await cliente();
    const tarjetaA = await crearTarjeta(ds, a.id, 1_000_000);
    const tarjetaB = await crearTarjeta(ds, b.id, 1_000_000);
    const item = await crearItemCarrito(ds, {
      codigoVuelo: v.codigo,
      idCliente: a.id,
      cantidadPasajeros: 2,
    });
    const barrera = await barreraVuelo(v.codigo);
    const r = await conBarrera([barrera], () => [
      peticion('post', '/pagos/carrito', a.token, {
        idTarjeta: tarjetaA,
        items: [
          {
            id: item,
            precioTiquete: '100000',
            viajeros: [viajeroValido(), viajeroValido()],
          },
        ],
      }),
      peticion(
        'post',
        '/pagos/directo',
        b.token,
        cuerpoDirecto(tarjetaB, v.codigo, [viajeroValido(), viajeroValido()]),
      ),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    const perdedor = r.find((x) => x.status === 409);
    expect(perdedor?.body.codigo).toBe('CUPO_INSUFICIENTE');
    expect(await contarPagos()).toBe(1);
    const saldos = [await saldoDe(tarjetaA), await saldoDe(tarjetaB)];
    expect(saldos.sort()).toEqual(['1000000', '800000']);
  }, 60_000);

  it('C9.2: doble envío del carrito: un 201 y un 409 ITEM_NO_DISPONIBLE; un PAGO y el saldo descontado una vez', async () => {
    const v = await crearVuelo(ds);
    const c = await cliente();
    const tarjeta = await crearTarjeta(ds, c.id, 1_000_000);
    const item = await crearItemCarrito(ds, {
      codigoVuelo: v.codigo,
      idCliente: c.id,
    });
    const cuerpo = {
      idTarjeta: tarjeta,
      items: [
        { id: item, precioTiquete: '100000', viajeros: [viajeroValido()] },
      ],
    };
    const barrera = await barreraVuelo(v.codigo);
    const r = await conBarrera([barrera], () => [
      peticion('post', '/pagos/carrito', c.token, cuerpo),
      peticion('post', '/pagos/carrito', c.token, cuerpo),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(r.find((x) => x.status === 409)?.body.codigo).toBe(
      'ITEM_NO_DISPONIBLE',
    );
    expect(await contarPagos()).toBe(1);
    expect(await saldoDe(tarjeta)).toBe('900000');
  }, 60_000);

  it('C9.2: doble pago de una reserva: un 201 y un 409 RESERVA_NO_PAGABLE', async () => {
    const v = await crearVuelo(ds);
    const c = await cliente();
    const tarjeta = await crearTarjeta(ds, c.id, 1_000_000);
    const res = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: c.id,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: enHoras(10),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });
    const cuerpo = { idTarjeta: tarjeta, reservas: [res.id] };
    const barrera = await barreraVuelo(v.codigo);
    const r = await conBarrera([barrera], () => [
      peticion('post', '/pagos/reservas', c.token, cuerpo),
      peticion('post', '/pagos/reservas', c.token, cuerpo),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(r.find((x) => x.status === 409)?.body.codigo).toBe(
      'RESERVA_NO_PAGABLE',
    );
    expect(await contarPagos()).toBe(1);
    expect(await saldoDe(tarjeta)).toBe('900000');
  }, 60_000);

  it('C9.2: doble compra directa: un 201 y un 409 REGLAS_VIAJEROS (J4)', async () => {
    const v = await crearVuelo(ds);
    const c = await cliente();
    const tarjeta = await crearTarjeta(ds, c.id, 1_000_000);
    const cuerpo = cuerpoDirecto(tarjeta, v.codigo);
    const barrera = await barreraVuelo(v.codigo);
    const r = await conBarrera([barrera], () => [
      peticion('post', '/pagos/directo', c.token, cuerpo),
      peticion('post', '/pagos/directo', c.token, cuerpo),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(r.find((x) => x.status === 409)?.body.codigo).toBe(
      'REGLAS_VIAJEROS',
    );
    expect(await contarPagos()).toBe(1);
    expect(await saldoDe(tarjeta)).toBe('900000');
  }, 60_000);

  it('C9.3: una recarga y un pago con la misma tarjeta a la vez: los dos 2xx, saldo = inicial + recarga − pago y saldo_posterior encadenado', async () => {
    const v = await crearVuelo(ds);
    const c = await cliente();
    const tarjeta = await crearTarjeta(ds, c.id, 500_000);
    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM tarjeta_simulada WHERE id_tarjeta = $1 FOR UPDATE`,
      [tarjeta],
    );
    const r = await conBarrera([barrera], () => [
      peticion('post', `/billetera/tarjetas/${tarjeta}/recargas`, c.token, {
        monto: 250_000,
      }),
      peticion(
        'post',
        '/pagos/directo',
        c.token,
        cuerpoDirecto(tarjeta, v.codigo),
      ),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 201]);
    expect(await saldoDe(tarjeta)).toBe('650000');
    const movs = await comprobarCadena(tarjeta);
    expect(movs).toHaveLength(3);
  }, 60_000);

  it('C9.4: un pago y la confirmación de fuerza mayor del mismo vuelo: sin 500 ni interbloqueo, cada uno con éxito o con su error de negocio', async () => {
    const v = await crearVuelo(ds, { salida: enHoras(72) });
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    const duenio = await cliente();
    const tarjetaDuenio = await crearTarjeta(ds, duenio.id, 1_000_000);
    const previa = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente: duenio.id,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjetaDuenio,
      tiquetes: [{ clase: Clase.ECONOMICA, precioPagado: 100_000 }],
    });
    const comprador = await cliente();
    const tarjeta = await crearTarjeta(ds, comprador.id, 1_000_000);
    const barrera = await barreraVuelo(v.codigo);
    const r = await conBarrera([barrera], () => [
      peticion(
        'post',
        '/pagos/directo',
        comprador.token,
        cuerpoDirecto(tarjeta, v.codigo),
      ),
      peticion(
        'post',
        `/admin/vuelos/${v.codigo}/fuerza-mayor`,
        firmarToken(admin.id),
        {
          version: 1,
          motivo: 'Cierre del aeropuerto por tormenta eléctrica',
          resoluciones: previa.idsTiquete.map((idTiquete) => ({
            idTiquete,
            tipo: 'REINTEGRAR',
          })),
        },
      ),
    ]);
    for (const x of r) {
      expect(x.status).toBeLessThan(500);
    }
    const [pago, fuerza] = r;
    expect([201, 409]).toContain(pago.status);
    expect([200, 409]).toContain(fuerza.status);
    await comprobarCadena(tarjeta);
    await comprobarCadena(tarjetaDuenio);
  }, 60_000);

  it('C9.5: un pago y el registro de una tarjeta del mismo cliente a la vez: sin interbloqueo y los dos terminan bien', async () => {
    const v = await crearVuelo(ds);
    const c = await cliente();
    const tarjeta = await crearTarjeta(ds, c.id, 1_000_000);
    const anio = Number(hoyEnColombia().slice(0, 4));
    const barreraVueloA = await barreraVuelo(v.codigo);
    const barreraCliente = await bloquearFila(
      ds,
      `SELECT 1 FROM cliente WHERE id_cliente = $1 FOR NO KEY UPDATE`,
      [c.id],
    );
    const r = await conBarrera([barreraVueloA, barreraCliente], () => [
      peticion(
        'post',
        '/pagos/directo',
        c.token,
        cuerpoDirecto(tarjeta, v.codigo),
      ),
      peticion('post', '/billetera/tarjetas', c.token, {
        tipo: 'DEBITO',
        numero: '5100000000000009',
        mesVencimiento: 12,
        anioVencimiento: anio + 2,
        titular: 'Camila Rojas',
      }),
    ]);
    expect(r.map((x) => x.status)).toEqual([201, 201]);
    expect(await saldoDe(tarjeta)).toBe('900000');
  }, 60_000);

  it('dos «agregar al carrito» con 9 ítems: uno 201 y uno 409 CARRITO_LLENO; quedan 10 ítems', async () => {
    const c = await cliente();
    for (let i = 0; i < 9; i++) {
      const v = await crearVuelo(ds);
      await crearItemCarrito(ds, { codigoVuelo: v.codigo, idCliente: c.id });
    }
    const a = await crearVuelo(ds);
    const b = await crearVuelo(ds);
    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM carrito WHERE id_cliente = $1 FOR UPDATE`,
      [c.id],
    );
    const agregar = (codigo: number) =>
      peticion('post', '/carrito/items', c.token, {
        pasajeros: 1,
        vuelos: [{ codigo, clase: 'ECONOMICA' }],
      });
    const r = await conBarrera([barrera], () => [
      agregar(a.codigo),
      agregar(b.codigo),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(r.find((x) => x.status === 409)?.body.codigo).toBe('CARRITO_LLENO');
    const f: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM reserva WHERE estado = 'EN_CARRITO'`,
    );
    expect(f[0].n).toBe('10');
  }, 60_000);

  it('quitar y pagar el mismo ítem a la vez: gana el pago (y el borrado no borra nada) o gana el borrado (y el pago da ITEM_NO_DISPONIBLE)', async () => {
    const v = await crearVuelo(ds);
    const c = await cliente();
    const tarjeta = await crearTarjeta(ds, c.id, 1_000_000);
    const item = await crearItemCarrito(ds, {
      codigoVuelo: v.codigo,
      idCliente: c.id,
    });
    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM reserva WHERE id_reserva = $1 FOR UPDATE`,
      [item],
    );
    const r = await conBarrera([barrera], () => [
      peticion('post', '/pagos/carrito', c.token, {
        idTarjeta: tarjeta,
        items: [
          { id: item, precioTiquete: '100000', viajeros: [viajeroValido()] },
        ],
      }),
      peticion('delete', `/carrito/items/${item}`, c.token),
    ]);
    const [pago, borrado] = r;
    const filas: { estado: string }[] = await ds.query(
      `SELECT estado FROM reserva WHERE id_reserva = $1`,
      [item],
    );
    if (pago.status === 201) {
      expect(borrado.status).toBe(404);
      expect(filas).toEqual([{ estado: 'PAGADA' }]);
      expect(await contarPagos()).toBe(1);
      expect(await saldoDe(tarjeta)).toBe('900000');
    } else {
      expect(pago.status).toBe(409);
      expect(pago.body.codigo).toBe('ITEM_NO_DISPONIBLE');
      expect(borrado.status).toBe(204);
      expect(filas).toEqual([]);
      expect(await contarPagos()).toBe(0);
      expect(await saldoDe(tarjeta)).toBe('1000000');
    }
  }, 60_000);
});
