/** Horas que deben pasar desde el último cálculo para volver a calcular (RV14, DB6). */
export const RECOMENDACION_PERIODO_HORAS = 24;

/** Vuelos que tiene una recomendación (RC1, RV19, DB6). */
export const RECOMENDACION_MAX_VUELOS = 6;

/** Días hacia atrás que cuentan las búsquedas del cliente (RC1, RC2, DB6). */
export const RECOMENDACION_DIAS_BUSQUEDAS = 90;

/** Horas sin actividad para que pueda salir el correo (RC4, DB6). */
export const RECOMENDACION_INACTIVIDAD_HORAS = 24;

/** Días que deben pasar entre dos correos de recomendaciones (RC4, DB6). */
export const RECOMENDACION_CORREO_DIAS = 7;

/** Días sin compras para que pueda salir el correo (RC4, P8a, DB6). */
export const RECOMENDACION_PAUSA_COMPRA_DIAS = 7;

/** Puntos del puntaje de RC1. */
export const PUNTOS_COMPRA_DESTINO = 3;
export const PUNTOS_COMPRA_ORIGEN = 2;
export const PUNTOS_BUSQUEDA_DESTINO = 1;
export const PUNTOS_BUSQUEDA_ORIGEN = 1;
export const PUNTOS_PROMOCION = 1;

/** Cada cuántos minutos corre la tarea interna (RC3, DS1). */
export const PERIODO_TAREA_RECOMENDACIONES_MINUTOS = 5;

/** Clientes que procesa la tarea por tanda. */
export const TAMANO_TANDA_RECOMENDACIONES = 100;
