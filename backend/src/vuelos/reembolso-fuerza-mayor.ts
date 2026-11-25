import { EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { TipoResolucion } from '../common/enums/tipo-resolucion.enum';
import { TipoTarjeta } from '../common/enums/tipo-tarjeta.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { esMayorDeEdad } from '../common/validaciones/fecha-nacimiento';
import { bloquearTarjetas } from '../finanzas/dominio/bloqueo-tarjetas';
import { encadenarSaldos } from '../finanzas/dominio/saldos';
import { tarjetaDeTiquetesSql } from './dominio/cadena-reserva';
import { edadEnColombia } from './dominio/edad';
import {
  ReservaSolucion,
  TiqueteSolucion,
  sumarDigitos,
} from './dominio/solucion-reserva';

export const MENSAJE_SIN_TARJETA =
  'No encontramos la tarjeta del pago de uno de los tiquetes que se reintegran.';

/** Tiquete por resolver, con lo que necesitan la solución y los correos. */
export interface TiqueteCargado extends TiqueteSolucion {
  idViajero: string;
  /** Porcentaje congelado del tiquete (B5); se copia al trasladarlo (X9). */
  porcentajeDescuento: number;
  /** Tarjeta del PAGO de la cadena (V10); `null` si no se halla. */
  tarjeta: { idTarjeta: string; tipo: TipoTarjeta; ultimos4: string } | null;
  viajero: TiqueteSolucion['viajero'] & {
    nombres: string;
    apellidos: string;
    edad: number;
  };
}

/** Reserva PAGADA con sus tiquetes sin resolución. */
export interface ReservaCargada extends ReservaSolucion {
  comprador: string;
  incluyeMenor: boolean;
  tiquetes: TiqueteCargado[];
}

/** Lo que `aplicarReembolsos` necesita de cada reserva: sus tiquetes a reembolsar. */
export interface ReservaAReembolsar {
  idReserva: string;
  tiquetes: Pick<TiqueteCargado, 'idTiquete' | 'precioPagado' | 'tarjeta'>[];
}

export interface ResultadoReembolsos {
  /** Reservas con al menos un tiquete reembolsado. */
  reservas: number;
  tiquetes: number;
  /** Dígitos enteros (DAT-3). */
  total: string;
}

/** A qué reservas se refiere `cargarTiquetesReserva`. */
export type CriterioReservas = { codigoVuelo: number } | { idReserva: string };

interface FilaTiquete {
  id_reserva: string;
  codigo_reserva: string;
  id_cliente: string;
  comprador_nombres: string;
  comprador_apellidos: string;
  id_tiquete: string;
  clase: Clase;
  precio_pagado: string;
  porcentaje_descuento: number;
  id_viajero: string;
  clave_documento: string;
  nombres: string;
  apellidos: string;
  fecha_nacimiento: string;
}

/**
 * Reservas PAGADA con sus tiquetes sin resolución (los T' de las reservas
 * derivadas también), con el comprador, el viajero y la tarjeta del PAGO de la
 * cadena `id_reserva_origen`. `criterio` elige las de un vuelo o una sola reserva.
 */
export async function cargarTiquetesReserva(
  manager: EntityManager,
  criterio: CriterioReservas,
  ahora: Date,
): Promise<ReservaCargada[]> {
  const porVuelo = 'codigoVuelo' in criterio;
  const filas: FilaTiquete[] = await manager.query(
    `SELECT r.id_reserva, r.codigo_reserva, r.id_cliente,
            u.nombres AS comprador_nombres, u.apellidos AS comprador_apellidos,
            t.id_tiquete, t.clase, trunc(t.precio_pagado)::text AS precio_pagado,
            t.porcentaje_descuento::int AS porcentaje_descuento,
            v.id_viajero, md5(v.tipo_documento || '|' || v.documento) AS clave_documento,
            v.nombres, v.apellidos,
            to_char(v.fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento
     FROM reserva r
     JOIN usuario u ON u.id_usuario = r.id_cliente
     JOIN tiquete t ON t.id_reserva = r.id_reserva
     JOIN viajero v ON v.id_viajero = t.id_viajero
     WHERE ${porVuelo ? 'r.codigo_vuelo = $1' : 'r.id_reserva = $1'}
       AND r.estado = 'PAGADA'
       AND NOT EXISTS (
         SELECT 1 FROM resolucion_afectacion ra WHERE ra.id_tiquete = t.id_tiquete)
     ORDER BY r.fecha_creacion, r.codigo_reserva, v.apellidos, v.nombres, t.id_tiquete`,
    [porVuelo ? criterio.codigoVuelo : criterio.idReserva],
  );
  const tarjetas = new Map<
    string,
    { id_tarjeta: string; tipo: TipoTarjeta; ultimos4: string }
  >();
  if (filas.length > 0) {
    const t: {
      id_tiquete: string;
      id_tarjeta: string;
      tipo: TipoTarjeta;
      ultimos4: string;
    }[] = await manager.query(tarjetaDeTiquetesSql(), [
      filas.map((f) => f.id_tiquete),
    ]);
    for (const x of t) {
      tarjetas.set(x.id_tiquete, x);
    }
  }
  const reservas = new Map<string, ReservaCargada>();
  for (const f of filas) {
    let reserva = reservas.get(f.id_reserva);
    if (!reserva) {
      reserva = {
        idReserva: f.id_reserva,
        codigoReserva: f.codigo_reserva,
        idCliente: f.id_cliente,
        comprador: `${f.comprador_nombres} ${f.comprador_apellidos}`,
        incluyeMenor: false,
        tiquetes: [],
      };
      reservas.set(f.id_reserva, reserva);
    }
    const menor = !esMayorDeEdad(f.fecha_nacimiento, ahora);
    reserva.incluyeMenor ||= menor;
    const tarjeta = tarjetas.get(f.id_tiquete);
    reserva.tiquetes.push({
      idTiquete: f.id_tiquete,
      clase: f.clase,
      precioPagado: f.precio_pagado,
      idViajero: f.id_viajero,
      porcentajeDescuento: f.porcentaje_descuento,
      tarjeta: tarjeta
        ? {
            idTarjeta: tarjeta.id_tarjeta,
            tipo: tarjeta.tipo,
            ultimos4: tarjeta.ultimos4,
          }
        : null,
      viajero: {
        idViajero: f.id_viajero,
        claveDocumento: f.clave_documento,
        nombres: f.nombres,
        apellidos: f.apellidos,
        menor,
        edad: edadEnColombia(f.fecha_nacimiento, ahora),
      },
    });
  }
  return [...reservas.values()];
}

/**
 * Bloquea las filas `reserva` (`FOR UPDATE`) en orden ascendente de id (X16:
 * vuelos → reservas → tarjetas). Devuelve los ids bloqueados. Es el punto de
 * arbitraje entre el administrador, el comprador y la tarea (plan §4.B).
 */
export async function bloquearReservas(
  manager: EntityManager,
  ids: string[],
): Promise<string[]> {
  const unicos = [...new Set(ids)].sort();
  if (unicos.length === 0) {
    return [];
  }
  const filas: { id_reserva: string }[] = await manager.query(
    `SELECT id_reserva FROM reserva
     WHERE id_reserva = ANY($1::uuid[])
     ORDER BY id_reserva FOR UPDATE`,
    [unicos],
  );
  return filas.map((f) => f.id_reserva);
}

/**
 * Reembolsa todos los tiquetes de `reservas` a la tarjeta del PAGO de su
 * cadena (V10, W4): resolución REINTEGRAR con `monto_reintegrado = precio_pagado`
 * y `automatica`, un REINTEGRO por tiquete ligado a la reserva del tiquete con su
 * `saldo_posterior`, y el saldo de la tarjeta. Todo en la transacción de
 * `manager`. Las tarjetas se bloquean aquí (en orden de id) antes de cualquier
 * escritura de esta función (X16, BD-6); quien llama ya bloqueó vuelos y reservas.
 * Una tarjeta vencida recibe el reembolso igual (W4).
 * @throws ErrorApi 409 `CONFLICTO` si no se halla la tarjeta de algún tiquete.
 */
export async function aplicarReembolsos(
  manager: EntityManager,
  reservas: ReservaAReembolsar[],
  opciones: { automatica: boolean },
): Promise<ResultadoReembolsos> {
  const reembolsos = reservas.flatMap((r) =>
    r.tiquetes.map((t) => ({
      idTiquete: t.idTiquete,
      idReserva: r.idReserva,
      monto: t.precioPagado,
      idTarjeta: t.tarjeta?.idTarjeta ?? null,
    })),
  );
  if (reembolsos.length === 0) {
    return { reservas: 0, tiquetes: 0, total: '0' };
  }
  if (reembolsos.some((x) => x.idTarjeta === null)) {
    throw sinTarjeta();
  }
  const saldos = await bloquearTarjetas(
    manager,
    reembolsos.map((x) => x.idTarjeta!),
  );
  if (reembolsos.some((x) => !saldos.has(x.idTarjeta!))) {
    throw sinTarjeta();
  }

  await manager.query(
    `INSERT INTO resolucion_afectacion (id_tiquete, tipo, monto_reintegrado, automatica)
     SELECT u.id_tiquete, $1::varchar, u.monto, $2::boolean
     FROM unnest($3::uuid[], $4::numeric[]) AS u(id_tiquete, monto)`,
    [
      TipoResolucion.REINTEGRAR,
      opciones.automatica,
      reembolsos.map((x) => x.idTiquete),
      reembolsos.map((x) => x.monto),
    ],
  );

  // Un movimiento por tiquete con su `saldo_posterior` encadenado desde el
  // saldo bloqueado. Las tarjetas van en orden ascendente de id y los
  // movimientos se insertan de uno en uno, para que `numero` siga el orden del
  // encadenamiento.
  const porTarjeta = new Map<string, typeof reembolsos>();
  for (const x of reembolsos) {
    porTarjeta.set(x.idTarjeta!, [...(porTarjeta.get(x.idTarjeta!) ?? []), x]);
  }
  for (const idTarjeta of [...porTarjeta.keys()].sort()) {
    const movimientos = porTarjeta.get(idTarjeta)!;
    const posteriores = encadenarSaldos(
      saldos.get(idTarjeta)!,
      movimientos.map((m) => m.monto),
    );
    for (const [i, m] of movimientos.entries()) {
      await manager.query(
        `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior)
         VALUES ($1, $2, 'REINTEGRO', $3, $4)`,
        [idTarjeta, m.idReserva, m.monto, posteriores[i]],
      );
    }
    await manager.query(
      `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
      [idTarjeta, posteriores[posteriores.length - 1]],
    );
  }

  return {
    reservas: new Set(reembolsos.map((x) => x.idReserva)).size,
    tiquetes: reembolsos.length,
    total: sumarDigitos(reembolsos.map((x) => x.monto)),
  };
}

function sinTarjeta(): ErrorApi {
  return new ErrorApi(409, CODIGOS_ERROR.CONFLICTO, MENSAJE_SIN_TARJETA);
}
