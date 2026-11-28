import { EntityManager } from 'typeorm';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { DisponibilidadService } from '../vuelos/disponibilidad.service';
import { CompraCheckin, cargarCompraCheckin } from './consultas-check-in';
import {
  CargaCheckin,
  MENSAJE_CHECKIN_VENCIDO,
} from './token-check-in.service';

/**
 * Piezas que comparten las transacciones del check-in (`CheckInService`) y de la
 * silla (`SillasService`): los errores del flujo, la exigencia de sesión del
 * identificado y el bloqueo en el orden de BD-6 (vuelo compartido, luego la
 * reserva; las sillas las bloquea cada una a su manera).
 */

export const MENSAJE_SIN_PERMISO =
  'No tienes permiso para realizar esta acción.';
export const MENSAJE_INICIA_DE_NUEVO =
  'Inicia el check-in otra vez para asignar la silla.';

/** 403: el token es del identificado y la sesión no es la del mismo cliente. */
export function checkinProhibido(): ErrorApi {
  return new ErrorApi(403, CODIGOS_ERROR.PROHIBIDO, MENSAJE_SIN_PERMISO);
}

/** 409: la reserva del token ya no existe (el token no sirve). */
export function checkinVencido(): ErrorApi {
  return new ErrorApi(
    409,
    CODIGOS_ERROR.CHECKIN_VENCIDO,
    MENSAJE_CHECKIN_VENCIDO,
  );
}

/** 409 con el motivo; `bloque` apunta al viajero cuando el motivo es de uno solo. */
export function checkinNoDisponible(
  mensaje: string,
  bloque?: number,
): ErrorApi {
  return new ErrorApi(
    409,
    CODIGOS_ERROR.CHECKIN_NO_DISPONIBLE,
    mensaje,
    bloque === undefined
      ? undefined
      : [{ campo: `bloques.${bloque}`, mensaje }],
  );
}

/** Con un token IDENTIFICADO, la petición debe traer la sesión del mismo cliente (plan §4.1). */
export function exigirSesionCheckin(
  carga: CargaCheckin,
  usuario: UsuarioAutenticado | undefined,
): void {
  if (
    carga.mod === 'IDENTIFICADO' &&
    (!usuario ||
      usuario.tipo !== TipoUsuario.CLIENTE ||
      usuario.id !== carga.cli)
  ) {
    throw checkinProhibido();
  }
}

/**
 * Bloquea en el orden de BD-6: el vuelo en modo compartido (SL4) y después la
 * fila de la reserva. El vuelo de una reserva no cambia, así que se lee antes
 * sin bloquear.
 * @throws ErrorApi 409 `CHECKIN_VENCIDO` si la reserva ya no existe.
 */
export async function bloquearVueloYReservaCheckin(
  manager: EntityManager,
  disponibilidad: DisponibilidadService,
  idReserva: string,
): Promise<void> {
  const previas: { codigo_vuelo: number }[] = await manager.query(
    `SELECT codigo_vuelo FROM reserva WHERE id_reserva = $1`,
    [idReserva],
  );
  if (previas.length === 0) {
    throw checkinVencido();
  }
  await disponibilidad.bloquearVueloCompartido(
    manager,
    previas[0].codigo_vuelo,
  );
  await manager.query(
    `SELECT id_reserva FROM reserva WHERE id_reserva = $1 FOR UPDATE`,
    [idReserva],
  );
}

/** Relee la compra del token dentro de la transacción; con el identificado, comprueba el dueño. */
export async function cargarCompraDelToken(
  manager: EntityManager,
  carga: CargaCheckin,
): Promise<CompraCheckin> {
  const compra = await cargarCompraCheckin(manager, carga.res);
  if (!compra) {
    throw checkinVencido();
  }
  if (carga.mod === 'IDENTIFICADO' && compra.idCliente !== carga.cli) {
    throw checkinProhibido();
  }
  return compra;
}
