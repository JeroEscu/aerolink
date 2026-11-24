/**
 * Constantes de configuración de las reservas (decisiones J3, J6, J8 y
 * clarificación 4 de la 017). Es el único lugar donde viven estos valores.
 */

/** Horas de vigencia de una reserva, o hasta el cierre de ventas si llega antes (J6). */
export const HORAS_VIGENCIA_RESERVA = 24;
/** Periodo de la tarea que guarda como VENCIDA las reservas sin pagar, en minutos (CU-19, J8). */
export const PERIODO_TAREA_VENCIMIENTO_MINUTOS = 5;
/** Reservas por página en «Mis viajes» (clarificación 4). */
export const TAMANO_PAGINA_RESERVAS = 10;
/** Horas antes de la salida hasta las que se puede cancelar una compra, en nacionales e internacionales (L2). */
export const HORAS_CANCELACION_COMPRA = 1;
