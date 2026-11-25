import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import {
  Barrera,
  bloquearFila,
  esperarBloqueados,
} from './utilidades/barrera-bloqueo';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearReserva,
  crearTarjeta,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { nacidoHaceAnios, viajeroValido } from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

interface Respuesta {
  status: number;
  body: { codigo?: string; mensaje?: string };
}

/**
 * Concurrencia de cancelar una compra (HU-18, H1.8, PRU-7, BD-6): cada caso toma
 * una fila con la barrera de la 016 para que las transacciones queden esperando
 * de verdad antes de seguir, y comprueba respuestas, movimientos y saldos.
 */
describe('Cancelar compra: concurrencia (e2e, HU-18 H1.8, PRU-7)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let idCliente: string;
  let token: string;
  let tarjeta: string;

  const peticion = (
    metodo: 'post' | 'get',
    ruta: string,
    tk: string,
    cuerpo?: object,
  ): Promise<Respuesta> => {
    const r = request(app.getHttpServer())
      [metodo](`/api${ruta}`)
      .set('Authorization', `Bearer ${tk}`);
    // `.then` envía la petición sin esperar su respuesta.
    return (cuerpo ? r.send(cuerpo) : r).then((x) => ({
      status: x.status,
      body: x.body as Respuesta['body'],
    }));
  };
  const cancelar = (id: string) =>
    peticion('post', `/compras/${id}/cancelacion`, token);

  /** Toma la barrera, lanza las peticiones, espera a verlas en espera y suelta. */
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
  const contarReintegros = async (): Promise<number> => {
    const f: { n: string }[] = await ds.query(
      `SELECT count(*)::text AS n FROM movimiento_financiero WHERE tipo = 'REINTEGRO'`,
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
  /** Compra PAGADA de dos tiquetes de 100.000 (200.000) pagada con la tarjeta. */
  const comprar = async (salida = enHoras(72)) => {
    const v = await crearVuelo(ds, { salida });
    const compra = await crearReserva(ds, {
      codigoVuelo: v.codigo,
      idCliente,
      estado: EstadoReserva.PAGADA,
      idTarjeta: tarjeta,
      tiquetes: [
        { clase: Clase.ECONOMICA, precioPagado: 100_000 },
        { clase: Clase.ECONOMICA, precioPagado: 100_000 },
      ],
    });
    return { v, compra };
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
    tarjeta = await crearTarjeta(ds, idCliente, 500_000);
  });

  it('H1.8-1: doble envío de la misma cancelación: un 200 y un 409 «ya cancelada»; un solo REINTEGRO y el saldo sube una vez', async () => {
    const { v, compra } = await comprar();
    expect(await saldoDe(tarjeta)).toBe('300000');
    const barrera = await barreraVuelo(v.codigo);
    const r = await conBarrera([barrera], () => [
      cancelar(compra.id),
      cancelar(compra.id),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    const perdedor = r.find((x) => x.status === 409);
    expect(perdedor?.body.codigo).toBe('COMPRA_NO_CANCELABLE');
    expect(perdedor?.body.mensaje).toBe(
      `La compra ${compra.codigo} ya está cancelada.`,
    );
    expect(await contarReintegros()).toBe(1);
    expect(await saldoDe(tarjeta)).toBe('500000');
    await comprobarCadena(tarjeta);
  }, 60_000);

  it('H1.8-2: cancelar la compra y cancelar el vuelo por fuerza mayor a la vez: sin 500 ni interbloqueo y nunca dos reintegros por los mismos tiquetes', async () => {
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    const { v, compra } = await comprar();
    const barrera = await barreraVuelo(v.codigo);
    const r = await conBarrera([barrera], () => [
      cancelar(compra.id),
      peticion(
        'post',
        `/admin/vuelos/${v.codigo}/fuerza-mayor`,
        firmarToken(admin.id),
        { version: 1, motivo: 'HUELGA' },
      ),
    ]);
    for (const x of r) {
      expect(x.status).toBeLessThan(500);
    }
    const [cancelacion, fuerza] = r;
    // O gana la cancelación del cliente (y la fuerza mayor ya no ve ventas) o
    // gana la fuerza mayor (y la compra ya no es cancelable): uno solo. La fuerza
    // mayor con ventana no reembolsa: la reserva queda pendiente de solución, sin
    // resoluciones ni REINTEGRO (E6).
    expect([cancelacion.status, fuerza.status].sort()).toEqual([200, 409]);
    const reintegros: { id_reserva: string }[] = await ds.query(
      `SELECT id_reserva FROM movimiento_financiero WHERE tipo = 'REINTEGRO'`,
    );
    const resoluciones: unknown[] = await ds.query(
      `SELECT 1 FROM resolucion_afectacion`,
    );
    expect(resoluciones).toHaveLength(0);
    if (cancelacion.status === 200) {
      expect(fuerza.status).toBe(409);
      expect(reintegros).toHaveLength(1);
      expect(await saldoDe(tarjeta)).toBe('500000');
    } else {
      expect(reintegros).toHaveLength(0);
      expect(await saldoDe(tarjeta)).toBe('300000');
      const estado: { estado: string }[] = await ds.query(
        `SELECT estado FROM reserva WHERE id_reserva = $1`,
        [compra.id],
      );
      expect(estado[0].estado).toBe('PAGADA');
    }
    await comprobarCadena(tarjeta);
  }, 60_000);

  it('H1.8-3: cancelar, pagar y recargar a la vez con la misma tarjeta: los tres terminan, el saldo es la suma de los movimientos y los saldo_posterior encadenan', async () => {
    const { compra } = await comprar();
    const otroVuelo = await crearVuelo(ds, { salida: enHoras(96) });
    expect(await saldoDe(tarjeta)).toBe('300000');
    const barrera = await bloquearFila(
      ds,
      `SELECT 1 FROM tarjeta_simulada WHERE id_tarjeta = $1 FOR UPDATE`,
      [tarjeta],
    );
    const r = await conBarrera(
      [barrera],
      () => [
        cancelar(compra.id),
        peticion('post', '/pagos/directo', token, {
          idTarjeta: tarjeta,
          vuelos: [
            {
              codigo: otroVuelo.codigo,
              clase: 'ECONOMICA',
              precioTiquete: '100000',
            },
          ],
          viajeros: [viajeroValido()],
        }),
        peticion('post', `/billetera/tarjetas/${tarjeta}/recargas`, token, {
          monto: 250_000,
        }),
      ],
      3,
    );
    expect(r.map((x) => x.status)).toEqual([200, 201, 201]);
    // 300.000 + 200.000 (reintegro) - 100.000 (pago) + 250.000 (recarga).
    expect(await saldoDe(tarjeta)).toBe('650000');
    const movs = await comprobarCadena(tarjeta);
    expect(movs.map((m) => m.tipo).sort()).toEqual([
      'PAGO',
      'PAGO',
      'RECARGA',
      'RECARGA',
      'REINTEGRO',
    ]);
    expect(await contarReintegros()).toBe(1);
  }, 60_000);
});
