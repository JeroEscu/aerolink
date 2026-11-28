import { Clase } from '../common/enums/clase.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';

/**
 * Constantes de configuración de los vuelos (decisiones M3, M7, V2, V4 y U2).
 * Es el único lugar donde viven estos valores; ningún otro archivo los repite.
 */

/** Sillas totales por tipo de vuelo (M7). */
export const CAPACIDAD = {
  [TipoVuelo.NACIONAL]: 150,
  [TipoVuelo.INTERNACIONAL]: 250,
} as const;

/** Cupos por clase y tipo de vuelo (M7). */
export const CUPOS_POR_CLASE = {
  [TipoVuelo.NACIONAL]: { [Clase.PRIMERA]: 25, [Clase.ECONOMICA]: 125 },
  [TipoVuelo.INTERNACIONAL]: { [Clase.PRIMERA]: 50, [Clase.ECONOMICA]: 200 },
} as const;

/** Las sillas 1 a N son de primera clase; el resto, económica (M7). */
export const ULTIMA_SILLA_PRIMERA = {
  [TipoVuelo.NACIONAL]: 25,
  [TipoVuelo.INTERNACIONAL]: 50,
} as const;

/** Radio medio de la Tierra para la distancia de Haversine (M3). */
export const RADIO_TIERRA_KM = 6371;
/** Velocidad de crucero para la duración (M3). */
export const VELOCIDAD_KMH = 800;
/** Minutos fijos de despegue y aterrizaje que se suman a la duración (M3). */
export const MINUTOS_DESPEGUE_ATERRIZAJE = 30;
/** La duración se redondea hacia arriba a múltiplos de estos minutos (M3). */
export const REDONDEO_DURACION_MINUTOS = 5;

/** Anticipación mínima para programar un vuelo, en horas (V2). */
export const ANTICIPACION_MINIMA_HORAS = {
  [TipoVuelo.NACIONAL]: 3,
  [TipoVuelo.INTERNACIONAL]: 6,
} as const;

/** Ventana mínima entre dos vuelos de la misma ruta, en minutos (V2). */
export const VENTANA_ENTRE_VUELOS_MINUTOS = 30;
/** Hasta cuántos días en el futuro se puede programar un vuelo (V2). */
export const HORIZONTE_MAXIMO_DIAS = 365;

/** Horas antes de la salida en que un vuelo deja de mostrarse (U2; = cierre del check-in, RF-49). */
export const VISIBILIDAD_HORAS = {
  [TipoVuelo.NACIONAL]: 1,
  [TipoVuelo.INTERNACIONAL]: 3,
} as const;

/** Periodo de la tarea que guarda los vuelos REALIZADO, en minutos (V4). */
export const PERIODO_TAREA_REALIZADO_MINUTOS = 5;
/** Horas antes de la salida en que abre el check-in (RF-49). */
export const APERTURA_CHECKIN_HORAS = 24;

/** Resultados por página de la búsqueda pública (U1, U5). */
export const TAMANO_PAGINA_BUSQUEDA = 10;
/** Máximo de resultados por página que admite la búsqueda. */
export const TAMANO_MAXIMO_BUSQUEDA = 50;
/** Solicitudes por minuto y por IP a la búsqueda pública (U5). */
export const LIMITE_BUSQUEDA_POR_MINUTO = 60;
/** Máximo de pasajeros de una búsqueda (1 a 5). */
export const MAX_PASAJEROS = 5;
/** Duración máxima que se puede pedir, en horas enteras (Clarificación 7). */
export const DURACION_MAXIMA_HORAS = 24;

/**
 * Máximo de tiquetes de un mismo cliente en un mismo vuelo (RF-20, J3). Vale por
 * separado para las RESERVADA vigentes (reservar) y para las PAGADAS (comprar).
 */
export const MAX_TIQUETES_POR_CLIENTE_Y_VUELO = 5;

/** Periodo de la tarea que reembolsa las reservas con el plazo de solución vencido, en minutos (E7). */
export const PERIODO_TAREA_REEMBOLSO_MINUTOS = 5;

/** Días que un aviso de cancelación (noticia CANCELACION) se lista desde su publicación (NT2, RV2, DB6). */
export const NOTICIA_AVISO_DIAS = 30;
