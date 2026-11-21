import { EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { Genero } from '../common/enums/genero.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import { esMenor } from '../finanzas/dominio/reglas-billetera';
import { MAX_TIQUETES_POR_CLIENTE_Y_VUELO } from '../vuelos/constantes-vuelos';
import { DisponibilidadService } from '../vuelos/disponibilidad.service';
import { CUENTA_COMO_VENTA } from '../vuelos/dominio/cupos';
import {
  abiertoAVenta,
  claveDocumento,
  documentosRepetidos,
  hayAdulto,
  tiquetesDisponiblesParaReservar,
} from './dominio/reglas-reserva';
import { ViajeroDto } from './dto/viajero.dto';
import { FilaVueloReserva } from './vuelo-reserva';

/**
 * Reglas de las reservas que comparten reservar (017), el carrito y el pago
 * (018). Reciben el `manager` para correr dentro de la transacción de quien las
 * llama; no abren transacciones ni bloquean filas por su cuenta (BD-6: el
 * bloqueo ordenado lo hace cada servicio antes de llamarlas).
 */

export const MENSAJE_DOCUMENTO_REPETIDO =
  'Este documento ya está en otro viajero de esta reserva.';
export const MENSAJE_DOCUMENTO_CON_TIQUETE =
  'Este documento ya tiene un tiquete en este vuelo';
export const MENSAJE_SIN_ADULTO =
  'Debe viajar al menos una persona mayor de edad.';
export const MENSAJE_REGLAS_VIAJEROS =
  'Revisa los viajeros: no cumplen las reglas de la reserva.';

const NOMBRE_CLASE: Record<Clase, string> = {
  [Clase.ECONOMICA]: 'Económica',
  [Clase.PRIMERA]: 'Primera',
};

export const mensajeVueloNoDisponible = (codigo: number) =>
  `El vuelo ${codigo} ya no está a la venta. Elige otro vuelo con «Cambiar vuelo».`;

export const mensajeCupoInsuficiente = (
  codigo: number,
  cantidad: number,
  clase: Clase,
) =>
  `El vuelo ${codigo} ya no tiene ${cantidad} ${cantidad === 1 ? 'cupo' : 'cupos'} en clase ${NOMBRE_CLASE[clase]}.`;

export const mensajeLimiteTiquetes = (codigo: number, reservados: number) => {
  const quedan = tiquetesDisponiblesParaReservar(reservados);
  if (quedan === 0) {
    return `No puedes reservar más tiquetes en el vuelo ${codigo}.`;
  }
  return `Superas el límite de ${MAX_TIQUETES_POR_CLIENTE_Y_VUELO} tiquetes. Ya tienes ${reservados} ${reservados === 1 ? 'tiquete reservado' : 'tiquetes reservados'} en el vuelo ${codigo}. Solo puedes reservar ${quedan} más.`;
};

export const mensajePrecioCambiado = (codigo: number) =>
  `El precio del vuelo ${codigo} cambió. Revisa el total nuevo antes de confirmar.`;

/** Un solo «ahora», el de la base, para toda la operación (riesgo 4 de la 017). */
export async function ahoraDeLaBase(manager: EntityManager): Promise<Date> {
  const [{ ahora }]: { ahora: Date }[] = await manager.query(
    `SELECT now() AS ahora`,
  );
  return new Date(ahora);
}

/** Solo un cliente mayor de edad reserva o compra (J5, O4); cada ruta pone su mensaje. */
export async function exigirMayorDeEdad(
  manager: EntityManager,
  idCliente: string,
  mensaje: string,
): Promise<void> {
  const filas: { fecha_nacimiento: string }[] = await manager.query(
    `SELECT fecha_nacimiento::text AS fecha_nacimiento
     FROM usuario WHERE id_usuario = $1`,
    [idCliente],
  );
  if (esMenor(filas[0].fecha_nacimiento)) {
    throw new ErrorApi(403, CODIGOS_ERROR.MENOR_DE_EDAD, mensaje);
  }
}

/**
 * El vuelo existe, está a la venta y tiene cupos en la clase (los dos primeros
 * pasos de la comprobación de un vuelo, J7). Devuelve su fila.
 */
export async function comprobarVenta(
  manager: EntityManager,
  filas: Map<number, FilaVueloReserva>,
  codigo: number,
  clase: Clase,
  pasajeros: number,
  ahora: Date,
  disponibilidad: Pick<DisponibilidadService, 'cuposDisponibles'>,
): Promise<FilaVueloReserva> {
  const fila = filas.get(codigo);
  if (
    !fila ||
    !abiertoAVenta(
      { estado: fila.estado, tipo: fila.tipo, salida: new Date(fila.salida) },
      ahora,
    )
  ) {
    throw new ErrorApi(
      409,
      CODIGOS_ERROR.VUELO_NO_DISPONIBLE,
      mensajeVueloNoDisponible(codigo),
    );
  }
  const cupos = await disponibilidad.cuposDisponibles(codigo, manager);
  if (cupos[clase] < pasajeros) {
    throw new ErrorApi(
      409,
      CODIGOS_ERROR.CUPO_INSUFICIENTE,
      mensajeCupoInsuficiente(codigo, pasajeros, clase),
    );
  }
  return fila;
}

/** J3 de las reservas: tiquetes RESERVADA vigentes del cliente en el vuelo. */
export async function tiquetesReservadosVigentes(
  manager: EntityManager,
  idCliente: string,
  codigoVuelo: number,
): Promise<number> {
  const [{ n }]: { n: number }[] = await manager.query(
    `SELECT count(*)::int AS n
     FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
     WHERE r.id_cliente = $1 AND r.codigo_vuelo = $2
       AND r.estado = 'RESERVADA' AND r.fecha_vencimiento > now()`,
    [idCliente, codigoVuelo],
  );
  return n;
}

/** J3 de las compras: tiquetes de reservas PAGADA del cliente en el vuelo (una cancelada ya no es PAGADA). */
export async function tiquetesPagados(
  manager: EntityManager,
  idCliente: string,
  codigoVuelo: number,
): Promise<number> {
  const [{ n }]: { n: number }[] = await manager.query(
    `SELECT count(*)::int AS n
     FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
     WHERE r.id_cliente = $1 AND r.codigo_vuelo = $2 AND r.estado = 'PAGADA'`,
    [idCliente, codigoVuelo],
  );
  return n;
}

/**
 * J4: índices de los viajeros cuyo documento (tipo y número) ya tiene un
 * tiquete que cuenta como venta en cada vuelo, de cualquier cliente. No dice
 * de quién es.
 */
export async function documentosConTiquete(
  manager: EntityManager,
  codigosVuelo: number[],
  viajeros: ViajeroDto[],
): Promise<Map<number, number[]>> {
  const filas: { codigo_vuelo: number; tipo: string; documento: string }[] =
    await manager.query(
      `SELECT DISTINCT r.codigo_vuelo, d.tipo, d.documento
       FROM unnest($2::text[], $3::text[]) AS d(tipo, documento)
       JOIN viajero vj ON vj.tipo_documento = d.tipo AND vj.documento = d.documento
       JOIN tiquete t ON t.id_viajero = vj.id_viajero
       JOIN reserva r ON r.id_reserva = t.id_reserva
       WHERE r.codigo_vuelo = ANY($1) AND ${CUENTA_COMO_VENTA('r')}`,
      [
        codigosVuelo,
        viajeros.map((v) => v.tipoDocumento),
        viajeros.map((v) => v.documento),
      ],
    );
  const claves = viajeros.map(claveDocumento);
  const porVuelo = new Map<number, number[]>();
  for (const f of filas) {
    const clave = claveDocumento({
      tipoDocumento: f.tipo,
      documento: f.documento,
    });
    const indices = porVuelo.get(f.codigo_vuelo) ?? [];
    claves.forEach((c, i) => {
      if (c === clave) {
        indices.push(i);
      }
    });
    porVuelo.set(f.codigo_vuelo, indices);
  }
  return porVuelo;
}

/** Un viajero por tiquete (B2) y sus tiquetes con el precio congelado (J10, B5). */
export async function insertarViajerosYTiquetes(
  manager: EntityManager,
  idReserva: string,
  clase: Clase,
  precio: string,
  porcentaje: number,
  viajeros: ViajeroDto[],
): Promise<void> {
  for (const v of viajeros) {
    const [{ id_viajero }]: { id_viajero: string }[] = await manager.query(
      `INSERT INTO viajero (tipo_documento, documento, nombres, apellidos, fecha_nacimiento,
                            genero, genero_otro, telefono, correo, nombre_contacto,
                            telefono_contacto, id_cliente)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
               (SELECT c.id_cliente FROM usuario u
                JOIN cliente c ON c.id_cliente = u.id_usuario
                WHERE u.tipo = 'CLIENTE' AND u.tipo_documento = $12 AND u.dni = $13))
       RETURNING id_viajero`,
      [
        v.tipoDocumento,
        v.documento,
        v.nombres,
        v.apellidos,
        v.fechaNacimiento,
        v.genero,
        v.genero === Genero.OTRO ? (v.generoOtro ?? null) : null,
        v.telefono,
        v.correo,
        v.nombreContacto,
        v.telefonoContacto,
        // Parámetros aparte para la búsqueda del cliente: Postgres no admite un tipo distinto para $1 y $2.
        v.tipoDocumento,
        v.documento,
      ],
    );
    await manager.query(
      `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
       VALUES ($1, $2, $3, $4, $5)`,
      [idReserva, id_viajero, clase, precio, porcentaje],
    );
  }
}

/** El documento no se repite dentro de la reserva (X13): 400 en el viajero repetido. `campoBase` es `viajeros` o `items.k.viajeros`. */
export function exigirSinRepetidos(
  viajeros: ViajeroDto[],
  campoBase = 'viajeros',
): void {
  const repetidos = documentosRepetidos(viajeros);
  if (repetidos.length > 0) {
    throw new ErrorApi(
      400,
      CODIGOS_ERROR.VALIDACION,
      MENSAJE_VALIDACION,
      repetidos.map((i) => ({
        campo: `${campoBase}.${i}.documento`,
        mensaje: MENSAJE_DOCUMENTO_REPETIDO,
      })),
    );
  }
}

/** Debe viajar al menos un adulto (J5): 409 `REGLAS_VIAJEROS` en el campo de la lista. */
export function exigirAdulto(
  viajeros: ViajeroDto[],
  campoBase = 'viajeros',
): void {
  if (!hayAdulto(viajeros, new Date())) {
    throw reglasViajeros([{ campo: campoBase, mensaje: MENSAJE_SIN_ADULTO }]);
  }
}

export function reglasViajeros(errores: ErrorCampo[]): ErrorApi {
  return new ErrorApi(
    409,
    CODIGOS_ERROR.REGLAS_VIAJEROS,
    MENSAJE_REGLAS_VIAJEROS,
    errores,
  );
}

/** Precio por tiquete de la clase, con la promoción vigente. */
export function precioDe(fila: FilaVueloReserva, clase: Clase): string {
  return clase === Clase.ECONOMICA
    ? fila.precio_economica
    : fila.precio_primera;
}

/**
 * Filas de un `UPDATE` o `DELETE ... RETURNING`. Con TypeORM y pg, `query`
 * devuelve `[filas, cantidad]` en esos casos y solo `filas` en un `SELECT`.
 */
export function filasAfectadas<T>(resultado: unknown): T[] {
  if (Array.isArray(resultado) && Array.isArray(resultado[0])) {
    return resultado[0] as T[];
  }
  return Array.isArray(resultado) ? (resultado as T[]) : [];
}

/** J3 de las compras de varios vuelos en una sola consulta: tiquetes PAGADA del cliente por vuelo. */
export async function tiquetesPagadosPorVuelo(
  manager: EntityManager,
  idCliente: string,
  codigosVuelo: number[],
): Promise<Map<number, number>> {
  const filas: { codigo_vuelo: number; n: number }[] = await manager.query(
    `SELECT r.codigo_vuelo, count(t.id_tiquete)::int AS n
     FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
     WHERE r.id_cliente = $1 AND r.codigo_vuelo = ANY($2) AND r.estado = 'PAGADA'
     GROUP BY r.codigo_vuelo`,
    [idCliente, codigosVuelo],
  );
  return new Map(filas.map((f) => [f.codigo_vuelo, f.n]));
}
