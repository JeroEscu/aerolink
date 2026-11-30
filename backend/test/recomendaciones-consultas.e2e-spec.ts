import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import {
  Ejecutor,
  leerCandidatos,
  leerExclusiones,
  leerFechaUltimoPago,
  leerHistorial,
  leerUltimaRecomendacion,
  leerUltimoCorreo,
  leerVuelosValidos,
} from '../src/recomendaciones/consultas-recomendaciones';
import { claveRuta } from '../src/recomendaciones/dominio/puntaje';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../src/common/enums/estado-vuelo.enum';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  ciudadPorNombre,
  crearItemCarrito,
  crearPromocion,
  crearReserva,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { limpiarBase } from './utilidades/limpiar-base';

const DIA = 24 * 3_600_000;
const en = (dias: number) => new Date(Date.now() + dias * DIA);

describe('Consultas de recomendaciones (tarea 6) (e2e)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let ejecutor: Ejecutor;

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
    ejecutor = ds;
  });

  beforeEach(async () => {
    await limpiarBase(ds);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  const pagada = (
    idCliente: string,
    codigoVuelo: number,
    estado = EstadoReserva.PAGADA,
  ) => crearReserva(ds, { idCliente, codigoVuelo, estado, tiquetes: [] });

  it('historial: cuenta compras PAGADAS (no canceladas, vencidas ni de vuelos CANCELADOS) y búsquedas de 90 días', async () => {
    const cliente = (await crearCuenta(ds)).id;
    const pereira = await ciudadPorNombre(ds, 'Pereira');
    const cartagena = await ciudadPorNombre(ds, 'Cartagena');
    const bogota = await ciudadPorNombre(ds, 'Bogotá');
    const v1 = await crearVuelo(ds, {
      origen: 'Pereira',
      destino: 'Cartagena',
    });
    const v2 = await crearVuelo(ds, { origen: 'Pereira', destino: 'Bogotá' });
    const cancelado = await crearVuelo(ds, {
      origen: 'Pereira',
      destino: 'Bogotá',
      estado: EstadoVuelo.CANCELADO,
    });
    await pagada(cliente, v1.codigo);
    await pagada(cliente, v1.codigo, EstadoReserva.CANCELADA);
    await crearReserva(ds, {
      idCliente: cliente,
      codigoVuelo: v2.codigo,
      estado: EstadoReserva.VENCIDA,
      tiquetes: [],
    });
    await pagada(cliente, cancelado.codigo);
    await ds.query(
      `INSERT INTO busqueda (id_cliente, criterios, fecha_hora) VALUES
        ($1, $2::jsonb, now() - interval '1 day'),
        ($1, $3::jsonb, now() - interval '30 days'),
        ($1, $4::jsonb, now() - interval '100 days'),
        ($1, '{"clase":"PRIMERA"}'::jsonb, now())`,
      [
        cliente,
        JSON.stringify({ origen: pereira.id, destino: cartagena.id }),
        JSON.stringify({ origen: pereira.id }),
        JSON.stringify({ origen: pereira.id, destino: bogota.id }),
      ],
    );

    const h = await leerHistorial(ejecutor, cliente);
    expect([...h.comprasPorDestino]).toEqual([[cartagena.id, 1]]);
    expect([...h.comprasPorOrigen]).toEqual([[pereira.id, 1]]);
    expect([...h.busquedasPorDestino]).toEqual([[cartagena.id, 1]]);
    expect([...h.busquedasPorOrigen]).toEqual([[pereira.id, 2]]);
  });

  it('exclusiones: reserva vigente, compra y carrito por vuelo; compra futura por ruta', async () => {
    const cliente = (await crearCuenta(ds)).id;
    const pereira = await ciudadPorNombre(ds, 'Pereira');
    const bogota = await ciudadPorNombre(ds, 'Bogotá');
    const reservado = await crearVuelo(ds, { destino: 'Medellín' });
    const vencida = await crearVuelo(ds, { destino: 'Cali' });
    const enCarrito = await crearVuelo(ds, { destino: 'Cartagena' });
    const comprado = await crearVuelo(ds, { destino: 'Bogotá' });
    const salido = await crearVuelo(ds, {
      origen: 'Medellín',
      destino: 'Cali',
      salida: en(-3),
    });
    await crearReserva(ds, {
      idCliente: cliente,
      codigoVuelo: reservado.codigo,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: en(1),
      tiquetes: [],
    });
    await crearReserva(ds, {
      idCliente: cliente,
      codigoVuelo: vencida.codigo,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: new Date(Date.now() - 1000),
      tiquetes: [],
    });
    await crearItemCarrito(ds, {
      codigoVuelo: enCarrito.codigo,
      idCliente: cliente,
    });
    await pagada(cliente, comprado.codigo);
    await pagada(cliente, salido.codigo);

    const e = await leerExclusiones(ejecutor, cliente);
    expect([...e.codigosVueloExcluidos].sort()).toEqual(
      [
        reservado.codigo,
        enCarrito.codigo,
        comprado.codigo,
        salido.codigo,
      ].sort(),
    );
    // Solo la compra de un vuelo que aún no sale excluye la ruta.
    expect([...e.rutasExcluidas]).toEqual([claveRuta(pereira.id, bogota.id)]);
  });

  it('candidatos: solo PROGRAMADOS con ventas abiertas (U2) y con la marca de promoción', async () => {
    const normal = await crearVuelo(ds, { destino: 'Medellín' });
    const conPromocion = await crearVuelo(ds, { destino: 'Cali' });
    await crearPromocion(ds, conPromocion.codigo);
    const inactiva = await crearVuelo(ds, { destino: 'Cartagena' });
    await crearPromocion(ds, inactiva.codigo, 20, false);
    await crearVuelo(ds, { destino: 'Bogotá', estado: EstadoVuelo.CANCELADO });
    await crearVuelo(ds, { destino: 'Bogotá', salida: en(-1) });
    // Nacional que sale en 50 min: ventas cerradas (J7, U2).
    await crearVuelo(ds, {
      destino: 'Bogotá',
      salida: new Date(Date.now() + 50 * 60_000),
    });

    const c = await leerCandidatos(ejecutor);
    expect(
      c.map((x) => [x.codigo, x.tienePromocion]).sort((a, b) => a[0] - b[0]),
    ).toEqual(
      [
        [normal.codigo, false],
        [conPromocion.codigo, true],
        [inactiva.codigo, false],
      ].sort((a, b) => Number(a[0]) - Number(b[0])),
    );
  });

  it('filtro al mostrar (P2a): descarta lo no válido y lo excluido, y trae precio y «desde»', async () => {
    const cliente = (await crearCuenta(ds)).id;
    const bueno = await crearVuelo(ds, { destino: 'Medellín' });
    await crearPromocion(ds, bueno.codigo, 20);
    const cancelado = await crearVuelo(ds, {
      destino: 'Cali',
      estado: EstadoVuelo.CANCELADO,
    });
    const reservado = await crearVuelo(ds, { destino: 'Cartagena' });
    await crearReserva(ds, {
      idCliente: cliente,
      codigoVuelo: reservado.codigo,
      estado: EstadoReserva.RESERVADA,
      fechaVencimiento: en(1),
      tiquetes: [{ clase: Clase.ECONOMICA }],
    });

    const filas = await leerVuelosValidos(ejecutor, cliente, [
      bueno.codigo,
      cancelado.codigo,
      reservado.codigo,
    ]);
    expect(filas).toHaveLength(1);
    expect(Number(filas[0].codigo_vuelo)).toBe(bueno.codigo);
    expect(filas[0].promocion).toBe(20);
    expect(filas[0].precio_economica).toBe('80000');
    expect(filas[0].cupos_economica).toBeGreaterThan(0);
    expect(await leerVuelosValidos(ejecutor, cliente, [])).toEqual([]);
  });

  it('última recomendación, último correo y último pago', async () => {
    const cliente = (await crearCuenta(ds)).id;
    expect(await leerUltimaRecomendacion(ejecutor, cliente)).toBeNull();
    expect(await leerUltimoCorreo(ejecutor, cliente)).toBeNull();
    expect(await leerFechaUltimoPago(ejecutor, cliente)).toBeNull();

    const a = await crearVuelo(ds, { destino: 'Medellín' });
    const b = await crearVuelo(ds, { destino: 'Cali' });
    const insertar = async (
      generada: string,
      notificada: string | null,
      vuelos: [number, number][],
    ) => {
      const f: { id_recomendacion: string }[] = await ds.query(
        `INSERT INTO recomendacion (id_cliente, fecha_generacion, notificada_por_correo, fecha_notificacion)
         VALUES ($1, $2::timestamptz, $3, $4::timestamptz) RETURNING id_recomendacion`,
        [cliente, generada, notificada !== null, notificada],
      );
      for (const [codigo, puntaje] of vuelos) {
        await ds.query(
          `INSERT INTO recomendacion_vuelo (id_recomendacion, codigo_vuelo, puntaje) VALUES ($1, $2, $3)`,
          [f[0].id_recomendacion, codigo, puntaje],
        );
      }
      return f[0].id_recomendacion;
    };
    const vieja = await insertar(
      '2030-01-01T00:00:00Z',
      '2030-01-02T00:00:00Z',
      [[a.codigo, 3]],
    );
    const nueva = await insertar('2030-02-01T00:00:00Z', null, [
      [a.codigo, 2],
      [b.codigo, 5],
    ]);

    const ultima = await leerUltimaRecomendacion(ejecutor, cliente);
    expect(ultima?.id).toBe(nueva);
    expect(ultima?.vista).toBe(false);
    expect(ultima?.notificadaPorCorreo).toBe(false);
    expect(ultima?.vuelos).toEqual([
      { codigo: b.codigo, puntaje: 5 },
      { codigo: a.codigo, puntaje: 2 },
    ]);
    const correo = await leerUltimoCorreo(ejecutor, cliente);
    expect(correo?.id).toBe(vieja);
    expect(correo?.fechaNotificacion?.toISOString()).toBe(
      '2030-01-02T00:00:00.000Z',
    );

    await pagada(cliente, a.codigo);
    await pagada(cliente, b.codigo, EstadoReserva.CANCELADA);
    const pago = await leerFechaUltimoPago(ejecutor, cliente);
    expect(Date.now() - (pago?.getTime() ?? 0)).toBeLessThan(60_000);
  });
});
