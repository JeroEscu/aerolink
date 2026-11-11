import { Clase } from '../../common/enums/clase.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { CUPOS_POR_CLASE } from '../constantes-vuelos';

const ALIAS_VALIDO = /^[a-z_][a-z0-9_]*$/;
/** Alias internos de la subconsulta; el alias externo no puede coincidir (SEG-2). */
const ALIAS_RESERVA = 'rc';
const ALIAS_TIQUETE = 'tc';

/**
 * Una reserva cuenta como venta si está PAGADA o RESERVADA con vencimiento
 * futuro (V5). EN_CARRITO, VENCIDA y CANCELADA no cuentan. Es SQL fijo, sin
 * datos del usuario.
 */
export const CUENTA_COMO_VENTA = (r: string) =>
  `(${r}.estado = 'PAGADA' OR (${r}.estado = 'RESERVADA' AND ${r}.fecha_vencimiento > now()))`;

/**
 * Fragmento SQL de los cupos libres de una clase de un vuelo (M7, V5): la
 * capacidad de esa clase según el tipo menos los tiquetes de esa clase que
 * cuentan como venta. Es un entero (`int`). Única regla de cupos: la usan la
 * búsqueda, la lista, la ficha y el inicio. `alias` es el de la tabla `vuelo`;
 * lo escribe el programador y `clase` es un valor del enum, nunca datos del
 * usuario (SEG-2).
 */
export function cuposClaseSql(alias: string, clase: Clase): string {
  if (
    !ALIAS_VALIDO.test(alias) ||
    alias === ALIAS_RESERVA ||
    alias === ALIAS_TIQUETE
  ) {
    throw new Error(`Alias SQL no válido: ${alias}`);
  }
  if (clase !== Clase.ECONOMICA && clase !== Clase.PRIMERA) {
    throw new Error(`Clase no válida: ${String(clase)}`);
  }
  const nacional = CUPOS_POR_CLASE[TipoVuelo.NACIONAL][clase];
  const internacional = CUPOS_POR_CLASE[TipoVuelo.INTERNACIONAL][clase];
  return `((CASE ${alias}.tipo WHEN '${TipoVuelo.NACIONAL}' THEN ${nacional} ELSE ${internacional} END)
    - (SELECT count(*) FROM reserva ${ALIAS_RESERVA}
       JOIN tiquete ${ALIAS_TIQUETE} ON ${ALIAS_TIQUETE}.id_reserva = ${ALIAS_RESERVA}.id_reserva
       WHERE ${ALIAS_RESERVA}.codigo_vuelo = ${alias}.codigo_vuelo
         AND ${ALIAS_TIQUETE}.clase = '${clase}'
         AND ${CUENTA_COMO_VENTA(ALIAS_RESERVA)}))::int`;
}
