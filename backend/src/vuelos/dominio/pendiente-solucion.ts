import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { VISIBILIDAD_HORAS } from '../constantes-vuelos';

/**
 * Reserva pendiente de solución y su plazo (E6, E7). «Pendiente» no es un
 * estado guardado: es una reserva PAGADA de un vuelo CANCELADO cuyos tiquetes
 * no tienen resolución. El plazo es la salida del vuelo cancelado menos 1 h
 * (nacional) o 3 h (internacional), las mismas constantes de J7
 * (`VISIBILIDAD_HORAS`). Mismo estilo que `estado-efectivo.ts` y `cupos.ts`:
 * los alias los escribe el programador, nunca el usuario, y se validan para que
 * no entre texto arbitrario (SEG-2); el SQL es fijo.
 */

const ALIAS_VALIDO = /^[a-z_][a-z0-9_]*$/;
/** Alias internos de las subconsultas; el alias externo no puede coincidir (SEG-2). */
const ALIAS_INTERNOS = ['t_ps', 'ra_ps', 't_ra', 'ra_ra'];
/** La hora de comparación: `now()` o un parámetro `$n::timestamptz`. */
const AHORA_VALIDO = /^(now\(\)|\$[1-9][0-9]*::timestamptz)$/;

function validarAlias(alias: string): void {
  if (!ALIAS_VALIDO.test(alias) || ALIAS_INTERNOS.includes(alias)) {
    throw new Error(`Alias SQL no válido: ${alias}`);
  }
}

function validarAhora(ahora: string): void {
  if (!AHORA_VALIDO.test(ahora)) {
    throw new Error(`Hora SQL no válida: ${ahora}`);
  }
}

/** Plazo para elegir la solución: salida menos `VISIBILIDAD_HORAS` del tipo (E6). */
export function plazoSolucion(salida: Date, tipo: TipoVuelo): Date {
  return new Date(salida.getTime() - VISIBILIDAD_HORAS[tipo] * 3_600_000);
}

/** Dentro del plazo mientras `ahora < plazo`; en el plazo exacto ya venció (E7). */
export function enPlazo(plazo: Date, ahora: Date): boolean {
  return ahora.getTime() < plazo.getTime();
}

/** Misma regla que `plazoSolucion`, en SQL. `v` es el alias de la tabla `vuelo`. */
export function plazoSolucionSql(v: string): string {
  validarAlias(v);
  const nacional = VISIBILIDAD_HORAS[TipoVuelo.NACIONAL];
  const internacional = VISIBILIDAD_HORAS[TipoVuelo.INTERNACIONAL];
  return `(${v}.salida - (CASE ${v}.tipo WHEN '${TipoVuelo.NACIONAL}' THEN ${nacional} ELSE ${internacional} END) * interval '1 hour')`;
}

/**
 * Ningún tiquete de la reserva tiene resolución. Es todo o nada (E6): una
 * reserva nunca queda a medias. `r` es el alias de la tabla `reserva`.
 */
export function sinResolucionSql(r: string): string {
  validarAlias(r);
  return `NOT EXISTS (SELECT 1 FROM tiquete t_ps
               JOIN resolucion_afectacion ra_ps ON ra_ps.id_tiquete = t_ps.id_tiquete
               WHERE t_ps.id_reserva = ${r}.id_reserva)`;
}

/** PAGADA, vuelo CANCELADO y sin resoluciones (sin mirar el plazo). */
export function pendienteSolucionSql(r: string, v: string): string {
  validarAlias(r);
  validarAlias(v);
  return `(${r}.estado = 'PAGADA' AND ${v}.estado = 'CANCELADO' AND ${sinResolucionSql(r)})`;
}

/** Pendiente y dentro del plazo (`ahora < plazo`): el comprador aún puede elegir. */
export function pendienteVigenteSql(
  r: string,
  v: string,
  ahora = 'now()',
): string {
  validarAhora(ahora);
  return `(${pendienteSolucionSql(r, v)} AND ${ahora} < ${plazoSolucionSql(v)})`;
}

/** Pendiente con el plazo vencido (`ahora >= plazo`): le toca al reembolso automático. */
export function pendienteVencidaSql(
  r: string,
  v: string,
  ahora = 'now()',
): string {
  validarAhora(ahora);
  return `(${pendienteSolucionSql(r, v)} AND ${ahora} >= ${plazoSolucionSql(v)})`;
}

/** Algún tiquete de la reserva tiene una resolución creada por el sistema (E7). */
export function reembolsoAutomaticoSql(r: string): string {
  validarAlias(r);
  return `EXISTS (SELECT 1 FROM tiquete t_ra
           JOIN resolucion_afectacion ra_ra ON ra_ra.id_tiquete = t_ra.id_tiquete
           WHERE t_ra.id_reserva = ${r}.id_reserva AND ra_ra.automatica)`;
}
