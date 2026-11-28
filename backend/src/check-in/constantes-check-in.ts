import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';

/**
 * Constantes de configuración del check-in (DB6, CK3, CK7, CK8). Es el archivo
 * único del check-in: la apertura y el cierre de la ventana no se repiten, se
 * reexportan desde `vuelos/constantes-vuelos.ts`.
 */

/** Horas antes de la salida en que abre el check-in (RF-49, CK7). */
export { APERTURA_CHECKIN_HORAS } from '../vuelos/constantes-vuelos';
/** Horas antes de la salida en que cierra el check-in: 1 h nacional, 3 h internacional (CK7). */
export { VISIBILIDAD_HORAS as CIERRE_CHECKIN_HORAS } from '../vuelos/constantes-vuelos';

/** Minutos antes de la salida en que se embarca en un vuelo nacional (CK8, DB6). */
export const EMBARQUE_ANTES_NACIONAL_MIN = 40;
/** Minutos antes de la salida en que se embarca en un vuelo internacional (CK8, DB6). */
export const EMBARQUE_ANTES_INTERNACIONAL_MIN = 60;

/** Minutos de embarque antes de la salida según el tipo de vuelo. */
export const EMBARQUE_ANTES_MIN = {
  [TipoVuelo.NACIONAL]: EMBARQUE_ANTES_NACIONAL_MIN,
  [TipoVuelo.INTERNACIONAL]: EMBARQUE_ANTES_INTERNACIONAL_MIN,
} as const;

/** Intentos fallidos por minuto y por IP del check-in rápido (CK3, SEG-10). */
export const CHECKIN_RAPIDO_INTENTOS_POR_MINUTO = 10;

/** Vigencia del token de check-in, en minutos (clarificación 1). */
export const CHECKIN_TOKEN_MINUTOS = 30;
