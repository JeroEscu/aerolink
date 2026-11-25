import { DataSource } from 'typeorm';
import { Clase } from '../../src/common/enums/clase.enum';
import { EstadoReserva } from '../../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../../src/common/enums/estado-vuelo.enum';
import { siguienteCodigoReserva } from '../../src/reservas/codigo-reserva';
import { tarjetaDeTiquetesSql } from '../../src/vuelos/dominio/cadena-reserva';
import {
  PuntoRuta,
  calcularDuracionMinutos,
  calcularLlegada,
  deducirTipoVuelo,
} from '../../src/vuelos/dominio/ruta';
import { crearCuenta } from './fabricas';

/**
 * Fábricas de prueba de vuelos, viajeros, tarjetas y reservas. Insertan con SQL
 * parametrizado, sin servicios ni correos, directamente en `aerolink_test`.
 */

export interface CiudadPrueba extends PuntoRuta {
  id: string;
  nombre: string;
}

const UN_DIA_MS = 24 * 60 * 60 * 1000;

/** Busca una ciudad sembrada por su nombre (los UUID son aleatorios). */
export async function ciudadPorNombre(
  ds: DataSource,
  nombre: string,
): Promise<CiudadPrueba> {
  const filas: {
    id_ciudad: string;
    nombre: string;
    codigo_pais: string;
    latitud: number;
    longitud: number;
    habilitada_internacional: boolean;
  }[] = await ds.query(`SELECT * FROM ciudad WHERE nombre = $1`, [nombre]);
  if (filas.length === 0) {
    throw new Error(`La ciudad ${nombre} no está sembrada`);
  }
  const f = filas[0];
  return {
    id: f.id_ciudad,
    nombre: f.nombre,
    codigoPais: f.codigo_pais,
    latitud: f.latitud,
    longitud: f.longitud,
    habilitadaInternacional: f.habilitada_internacional,
  };
}

export interface OpcionesVuelo {
  origen?: string;
  destino?: string;
  /** Por defecto, dentro de 2 días. Acepta una fecha pasada (salta V2). */
  salida?: Date;
  costoEconomica?: number;
  costoPrimera?: number;
  estado?: EstadoVuelo;
  /** Clave `vuelos/<uuid>.<ext>`; por defecto, sin imagen. */
  imagen?: string | null;
}

export interface VueloCreado {
  codigo: number;
  tipo: string;
  salida: Date;
  llegada: Date;
  duracionMinutos: number;
}

/** Crea un vuelo con tipo, duración y llegada calculados con `ruta.ts`. */
export async function crearVuelo(
  ds: DataSource,
  opciones: OpcionesVuelo = {},
): Promise<VueloCreado> {
  const origen = await ciudadPorNombre(ds, opciones.origen ?? 'Pereira');
  const destino = await ciudadPorNombre(ds, opciones.destino ?? 'Bogotá');
  const tipo = deducirTipoVuelo(origen, destino);
  if (!tipo) {
    throw new Error('La ruta de prueba no es válida');
  }
  const salida = opciones.salida ?? new Date(Date.now() + 2 * UN_DIA_MS);
  const duracionMinutos = calcularDuracionMinutos(origen, destino);
  const llegada = calcularLlegada(salida, duracionMinutos);
  const filas: { codigo_vuelo: number }[] = await ds.query(
    `INSERT INTO vuelo (id_ciudad_origen, id_ciudad_destino, tipo, salida, duracion_minutos,
                        llegada, costo_economica, costo_primera, estado, imagen)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING codigo_vuelo`,
    [
      origen.id,
      destino.id,
      tipo,
      salida,
      duracionMinutos,
      llegada,
      opciones.costoEconomica ?? 100000,
      opciones.costoPrimera ?? 200000,
      opciones.estado ?? EstadoVuelo.PROGRAMADO,
      opciones.imagen ?? null,
    ],
  );
  return {
    codigo: filas[0].codigo_vuelo,
    tipo,
    salida,
    llegada,
    duracionMinutos,
  };
}

/** Crea un cliente activo (reutiliza `crearCuenta`) y devuelve su id. */
export async function crearCliente(ds: DataSource): Promise<string> {
  return (await crearCuenta(ds)).id;
}

let contadorViajero = 0;

/** Crea un viajero con documento único (modelo definitivo: tipo de documento, B2). */
export async function crearViajero(
  ds: DataSource,
  datos: Partial<{
    tipoDocumento: string;
    documento: string;
    nombres: string;
    apellidos: string;
    idCliente: string | null;
    fechaNacimiento: string;
    correo: string;
  }> = {},
): Promise<string> {
  contadorViajero += 1;
  const filas: { id_viajero: string }[] = await ds.query(
    `INSERT INTO viajero (tipo_documento, documento, nombres, apellidos, fecha_nacimiento, genero,
                          telefono, correo, nombre_contacto, telefono_contacto, id_cliente)
     VALUES ($1, $2, $3, $4, $7, 'FEMENINO', '3001234567', $5, 'Luis Pérez',
             '3007654321', $6)
     RETURNING id_viajero`,
    [
      datos.tipoDocumento ?? 'OTRO',
      datos.documento ?? `V${String(contadorViajero).padStart(8, '0')}`,
      datos.nombres ?? 'Ana',
      datos.apellidos ?? 'Pérez',
      datos.correo ?? `viajero${contadorViajero}@correo.co`,
      datos.idCliente ?? null,
      datos.fechaNacimiento ?? '1990-05-20',
    ],
  );
  return filas[0].id_viajero;
}

let contadorTarjeta = 0;

export interface OpcionesTarjeta {
  tipo?: 'CREDITO' | 'DEBITO';
  /** Último día de un mes (X10); por defecto 2035-12-31. */
  fechaVencimiento?: string;
}

/**
 * Crea una tarjeta (crédito por defecto). Con `saldo > 0` registra una RECARGA
 * con su `saldo_posterior`, para que el saldo sea siempre la suma de sus
 * movimientos (W2, W6).
 */
export async function crearTarjeta(
  ds: DataSource,
  idCliente: string,
  saldo = 0,
  opciones: OpcionesTarjeta = {},
): Promise<string> {
  contadorTarjeta += 1;
  const filas: { id_tarjeta: string }[] = await ds.query(
    `INSERT INTO tarjeta_simulada (id_cliente, numero, fecha_vencimiento, titular, tipo, saldo)
     VALUES ($1, $2, $3, 'Ana Pérez', $4, 0)
     RETURNING id_tarjeta`,
    [
      idCliente,
      String(4000000000000000 + contadorTarjeta),
      opciones.fechaVencimiento ?? '2035-12-31',
      opciones.tipo ?? 'CREDITO',
    ],
  );
  const id = filas[0].id_tarjeta;
  if (saldo > 0) {
    await ds.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, tipo, monto, saldo_posterior)
       VALUES ($1, 'RECARGA', $2, $2)`,
      [id, saldo],
    );
    await ds.query(
      `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
      [id, saldo],
    );
  }
  return id;
}

/** Crea el carrito del cliente, o devuelve el que ya tiene (B6). */
export async function crearCarrito(
  ds: DataSource,
  idCliente: string,
): Promise<string> {
  const filas: { id_carrito: string }[] = await ds.query(
    `INSERT INTO carrito (id_cliente) VALUES ($1)
     ON CONFLICT (id_cliente) DO UPDATE SET id_cliente = EXCLUDED.id_cliente
     RETURNING id_carrito`,
    [idCliente],
  );
  return filas[0].id_carrito;
}

export interface TiquetePrueba {
  clase: Clase;
  idSilla?: string;
  precioPagado?: number;
  /** Porcentaje congelado del tiquete (B5); 0 por defecto. */
  porcentajeDescuento?: number;
}

export interface OpcionesReserva {
  codigoVuelo: number;
  idCliente: string;
  estado: EstadoReserva;
  /** Obligatorio para RESERVADA; para VENCIDA, por defecto hace una hora. */
  fechaVencimiento?: Date | null;
  /** PAGADA: por defecto, ahora. */
  fechaPago?: Date;
  /** CANCELADA: por defecto, ahora. */
  fechaCancelacion?: Date;
  /**
   * EN_CARRITO: ítem del carrito del cliente (se crea o reutiliza), sin tiquetes
   * ni código (N5). Por defecto, económica para un pasajero.
   */
  clase?: Clase;
  cantidadPasajeros?: number;
  tiquetes: TiquetePrueba[];
  /**
   * Con PAGADA, registra un movimiento PAGO de esta tarjeta por el total que
   * DESCUENTA su saldo y guarda `saldo_posterior`. Lanza error si no alcanza.
   */
  idTarjeta?: string;
  /** Reserva derivada de otra (011): lleva `id_reserva_origen` y no tiene PAGO propio. */
  idReservaOrigen?: string;
  /** Datos del viajero de cada tiquete, en el mismo orden (por defecto, uno nuevo). */
  idsViajero?: string[];
}

export interface ReservaCreada {
  id: string;
  /** Vacío en un ítem EN_CARRITO (no tiene código). */
  codigo: string;
  idsTiquete: string[];
}

/** Crea una reserva con un viajero y un tiquete por cada elemento de `tiquetes`. */
export async function crearReserva(
  ds: DataSource,
  opciones: OpcionesReserva,
): Promise<ReservaCreada> {
  const enCarrito = opciones.estado === EstadoReserva.EN_CARRITO;
  const codigo = enCarrito ? null : await siguienteCodigoReserva(ds.manager);
  const ahora = new Date();
  const vencimiento =
    opciones.fechaVencimiento ??
    (opciones.estado === EstadoReserva.VENCIDA
      ? new Date(ahora.getTime() - 60 * 60 * 1000)
      : null);
  const idCarrito = enCarrito
    ? await crearCarrito(ds, opciones.idCliente)
    : null;
  const filas: { id_reserva: string }[] = await ds.query(
    `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, estado, fecha_vencimiento,
                          id_reserva_origen, fecha_pago, fecha_cancelacion, id_carrito, clase,
                          cantidad_pasajeros)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id_reserva`,
    [
      codigo,
      opciones.idCliente,
      opciones.codigoVuelo,
      opciones.estado,
      vencimiento,
      opciones.idReservaOrigen ?? null,
      opciones.estado === EstadoReserva.PAGADA
        ? (opciones.fechaPago ?? ahora)
        : null,
      opciones.estado === EstadoReserva.CANCELADA
        ? (opciones.fechaCancelacion ?? ahora)
        : null,
      idCarrito,
      enCarrito ? (opciones.clase ?? Clase.ECONOMICA) : null,
      enCarrito ? (opciones.cantidadPasajeros ?? 1) : null,
    ],
  );
  const id = filas[0].id_reserva;
  const idsTiquete: string[] = [];
  let total = 0;
  for (const [i, t] of opciones.tiquetes.entries()) {
    const precio = t.precioPagado ?? 100000;
    total += precio;
    const tiquete: { id_tiquete: string }[] = await ds.query(
      `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento,
                            id_silla)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id_tiquete`,
      [
        id,
        opciones.idsViajero?.[i] ?? (await crearViajero(ds)),
        t.clase,
        precio,
        t.porcentajeDescuento ?? 0,
        t.idSilla ?? null,
      ],
    );
    idsTiquete.push(tiquete[0].id_tiquete);
  }
  if (
    opciones.estado === EstadoReserva.PAGADA &&
    opciones.idTarjeta &&
    total > 0
  ) {
    const tarjeta: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada
       WHERE id_tarjeta = $1 FOR UPDATE`,
      [opciones.idTarjeta],
    );
    const saldo = BigInt(tarjeta[0].saldo);
    if (saldo < BigInt(total)) {
      throw new Error(
        `La tarjeta de prueba tiene saldo ${saldo} y el PAGO es de ${total}: crea la tarjeta con más saldo.`,
      );
    }
    const posterior = (saldo - BigInt(total)).toString();
    await ds.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior, fecha)
       VALUES ($1, $2, 'PAGO', $3, $4, $5)`,
      [opciones.idTarjeta, id, total, posterior, opciones.fechaPago ?? ahora],
    );
    await ds.query(
      `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
      [opciones.idTarjeta, posterior],
    );
  }
  return { id, codigo: codigo ?? '', idsTiquete };
}

/** Crea una noticia (por defecto VUELO) de un vuelo; `fecha` permite ordenar por publicación. */
export async function crearNoticia(
  ds: DataSource,
  opciones: {
    codigoVuelo: number;
    tipo?: 'VUELO' | 'PROMOCION' | 'CANCELACION';
    titulo?: string;
    contenido?: string;
    fecha?: Date;
    idPromocion?: string | null;
  },
): Promise<string> {
  const filas: { id_noticia: string }[] = await ds.query(
    `INSERT INTO noticia (tipo, titulo, contenido, fecha_publicacion, codigo_vuelo, id_promocion)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id_noticia`,
    [
      opciones.tipo ?? 'VUELO',
      opciones.titulo ?? 'Pereira → Bogotá',
      opciones.contenido ?? 'Sale pronto\nDesde $100.000',
      opciones.fecha ?? new Date(),
      opciones.codigoVuelo,
      opciones.idPromocion ?? null,
    ],
  );
  return filas[0].id_noticia;
}

/** Crea una promoción de un vuelo y devuelve su id. */
export async function crearPromocion(
  ds: DataSource,
  codigoVuelo: number,
  porcentaje = 20,
  activa = true,
): Promise<string> {
  const filas: { id_promocion: string }[] = await ds.query(
    `INSERT INTO promocion (codigo_vuelo, porcentaje_descuento, activa)
     VALUES ($1, $2, $3) RETURNING id_promocion`,
    [codigoVuelo, porcentaje, activa],
  );
  return filas[0].id_promocion;
}

/**
 * Crea un ítem EN_CARRITO de un vuelo en el carrito del cliente (se crea o se
 * reutiliza), sin tiquetes ni código (N5). Por defecto, económica y 1 pasajero.
 */
export async function crearItemCarrito(
  ds: DataSource,
  opciones: {
    codigoVuelo: number;
    idCliente: string;
    clase?: Clase;
    cantidadPasajeros?: number;
  },
): Promise<string> {
  const { id } = await crearReserva(ds, {
    codigoVuelo: opciones.codigoVuelo,
    idCliente: opciones.idCliente,
    estado: EstadoReserva.EN_CARRITO,
    clase: opciones.clase,
    cantidadPasajeros: opciones.cantidadPasajeros,
    tiquetes: [],
  });
  return id;
}

export interface OpcionesResolucion {
  tipo: 'REINTEGRAR' | 'REPROGRAMAR' | 'REUBICAR';
  /** La creó el sistema (E7); por defecto falso. */
  automatica?: boolean;
  /** `resolucion_afectacion.fecha`; por defecto, ahora. */
  fecha?: Date;
  /** REPROGRAMAR y REUBICAR. */
  codigoVueloNuevo?: number;
  /** Solo estos tiquetes de la reserva; por defecto, todos. */
  idsTiquete?: string[];
}

/**
 * Resuelve todos los tiquetes de una reserva, solo para preparar datos (020):
 * inserta una resolución por tiquete y, en REINTEGRAR, un REINTEGRO por tiquete
 * en la tarjeta del PAGO de la cadena, con su `saldo_posterior` y el saldo. En
 * REPROGRAMAR y REUBICAR crea además la reserva nueva PAGADA en el vuelo nuevo
 * (una por llamada, con `id_reserva_origen`, la `fecha_pago` de la de origen y
 * un T' por tiquete con su clase, viajero, precio y porcentaje, sin PAGO), como
 * lo deja la solución del comprador (V10, X9).
 */
export async function resolverTiquetes(
  ds: DataSource,
  idReserva: string,
  opciones: OpcionesResolucion,
): Promise<void> {
  const todos: {
    id_tiquete: string;
    precio: string;
    id_viajero: string;
    clase: Clase;
    porcentaje: number;
  }[] = await ds.query(
    `SELECT id_tiquete, trunc(precio_pagado)::text AS precio, id_viajero, clase,
            porcentaje_descuento::int AS porcentaje
     FROM tiquete WHERE id_reserva = $1 ORDER BY id_tiquete`,
    [idReserva],
  );
  const tiquetes = todos.filter(
    (t) => !opciones.idsTiquete || opciones.idsTiquete.includes(t.id_tiquete),
  );
  const reintegra = opciones.tipo === 'REINTEGRAR';
  const tarjetas: { id_tiquete: string; id_tarjeta: string }[] = reintegra
    ? await ds.query(tarjetaDeTiquetesSql(), [
        tiquetes.map((t) => t.id_tiquete),
      ])
    : [];
  for (const t of tiquetes) {
    await ds.query(
      `INSERT INTO resolucion_afectacion (id_tiquete, tipo, codigo_vuelo_nuevo,
                                          monto_reintegrado, automatica, fecha)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6::timestamptz, now()))`,
      [
        t.id_tiquete,
        opciones.tipo,
        reintegra ? null : (opciones.codigoVueloNuevo ?? null),
        reintegra ? t.precio : null,
        opciones.automatica ?? false,
        opciones.fecha ?? null,
      ],
    );
    if (!reintegra) {
      continue;
    }
    const tarjeta = tarjetas.find((x) => x.id_tiquete === t.id_tiquete);
    if (!tarjeta) {
      throw new Error(
        'La reserva de prueba no tiene un PAGO con tarjeta: crea la reserva con `idTarjeta`.',
      );
    }
    const saldo: { saldo: string }[] = await ds.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada
       WHERE id_tarjeta = $1 FOR UPDATE`,
      [tarjeta.id_tarjeta],
    );
    const posterior = (BigInt(saldo[0].saldo) + BigInt(t.precio)).toString();
    await ds.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior, fecha)
       VALUES ($1, $2, 'REINTEGRO', $3, $4, COALESCE($5::timestamptz, now()))`,
      [
        tarjeta.id_tarjeta,
        idReserva,
        t.precio,
        posterior,
        opciones.fecha ?? null,
      ],
    );
    await ds.query(
      `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
      [tarjeta.id_tarjeta, posterior],
    );
  }
  if (!reintegra && tiquetes.length > 0) {
    const nueva: { id_reserva: string }[] = await ds.query(
      `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, id_reserva_origen,
                            estado, fecha_pago)
       SELECT $1::varchar, o.id_cliente, $2::int, o.id_reserva, 'PAGADA', o.fecha_pago
       FROM reserva o WHERE o.id_reserva = $3
       RETURNING id_reserva`,
      [
        await siguienteCodigoReserva(ds.manager),
        opciones.codigoVueloNuevo ?? null,
        idReserva,
      ],
    );
    for (const t of tiquetes) {
      await ds.query(
        `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
         VALUES ($1, $2, $3, $4, $5)`,
        [nueva[0].id_reserva, t.id_viajero, t.clase, t.precio, t.porcentaje],
      );
    }
  }
}
