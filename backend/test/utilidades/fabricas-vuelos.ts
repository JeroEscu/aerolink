import { DataSource } from 'typeorm';
import { Clase } from '../../src/common/enums/clase.enum';
import { EstadoReserva } from '../../src/common/enums/estado-reserva.enum';
import { EstadoVuelo } from '../../src/common/enums/estado-vuelo.enum';
import { siguienteCodigoReserva } from '../../src/reservas/codigo-reserva';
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

/** Crea un viajero con documento único. */
export async function crearViajero(
  ds: DataSource,
  datos: Partial<{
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
    `INSERT INTO viajero (documento, nombres, apellidos, fecha_nacimiento, genero, telefono,
                          correo, nombre_contacto, telefono_contacto, id_cliente)
     VALUES ($1, $2, $3, $6, 'FEMENINO', '3001234567', $4, 'Luis Pérez',
             '3007654321', $5)
     RETURNING id_viajero`,
    [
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

/** Crea una tarjeta de crédito con el saldo dado. */
export async function crearTarjeta(
  ds: DataSource,
  idCliente: string,
  saldo = 0,
): Promise<string> {
  contadorTarjeta += 1;
  const filas: { id_tarjeta: string }[] = await ds.query(
    `INSERT INTO tarjeta_simulada (id_cliente, numero, fecha_vencimiento, titular, tipo, saldo)
     VALUES ($1, $2, '2035-12-31', 'Ana Pérez', 'CREDITO', $3)
     RETURNING id_tarjeta`,
    [idCliente, String(4000000000000000 + contadorTarjeta), saldo],
  );
  return filas[0].id_tarjeta;
}

export interface TiquetePrueba {
  clase: Clase;
  idSilla?: string;
  precioPagado?: number;
}

export interface OpcionesReserva {
  codigoVuelo: number;
  idCliente: string;
  estado: EstadoReserva;
  /** Obligatorio para RESERVADA; para las demás es opcional. */
  fechaVencimiento?: Date | null;
  tiquetes: TiquetePrueba[];
  /** Con PAGADA, registra un movimiento PAGO de esta tarjeta por el total. */
  idTarjeta?: string;
  /** Reserva derivada de otra (011): lleva `id_reserva_origen` y no tiene PAGO propio. */
  idReservaOrigen?: string;
  /** Datos del viajero de cada tiquete, en el mismo orden (por defecto, uno nuevo). */
  idsViajero?: string[];
}

export interface ReservaCreada {
  id: string;
  codigo: string;
  idsTiquete: string[];
}

/** Crea una reserva con un viajero y un tiquete por cada elemento de `tiquetes`. */
export async function crearReserva(
  ds: DataSource,
  opciones: OpcionesReserva,
): Promise<ReservaCreada> {
  const codigo = await siguienteCodigoReserva(ds.manager);
  const filas: { id_reserva: string }[] = await ds.query(
    `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, estado, fecha_vencimiento,
                          id_reserva_origen)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id_reserva`,
    [
      codigo,
      opciones.idCliente,
      opciones.codigoVuelo,
      opciones.estado,
      opciones.fechaVencimiento ?? null,
      opciones.idReservaOrigen ?? null,
    ],
  );
  const id = filas[0].id_reserva;
  const idsTiquete: string[] = [];
  let total = 0;
  for (const [i, t] of opciones.tiquetes.entries()) {
    const precio = t.precioPagado ?? 100000;
    total += precio;
    const tiquete: { id_tiquete: string }[] = await ds.query(
      `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, id_silla)
       VALUES ($1, $2, $3, $4, $5) RETURNING id_tiquete`,
      [
        id,
        opciones.idsViajero?.[i] ?? (await crearViajero(ds)),
        t.clase,
        precio,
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
    await ds.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto)
       VALUES ($1, $2, 'PAGO', $3)`,
      [opciones.idTarjeta, id, total],
    );
  }
  return { id, codigo, idsTiquete };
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
      opciones.contenido ?? 'Sale pronto\nDesde $ 100.000',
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
