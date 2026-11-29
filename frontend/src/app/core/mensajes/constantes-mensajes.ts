/**
 * Copia de las constantes del backend (`mensajeria/constantes-mensajeria.ts`) y de la regla de
 * longitud, con la misma tabla de casos (DB6). El backend valida siempre; esto es solo experiencia.
 */
export const MENSAJE_MAX_CARACTERES = 1000;
export const MENSAJES_PENDIENTES_MAX = 3;

export const MENSAJE_ERROR_VACIO = 'Escribe un mensaje antes de enviar.';
export const MENSAJE_ERROR_LARGO = 'El mensaje no puede pasar de 1000 caracteres.';
export const MENSAJE_ESPERA_RESPUESTA = 'Espera la respuesta de un administrador';

/** Caracteres (puntos de código) del texto, igual que `MaxLength` del backend: un emoji cuenta 1. */
export function longitudMensaje(texto: string): number {
  return [...texto].length;
}

/** Error de longitud tras quitar los espacios de los extremos (como el backend), o null si es válido. */
export function errorDeMensaje(texto: string): string | null {
  const largo = longitudMensaje(texto.trim());
  if (largo === 0) {
    return MENSAJE_ERROR_VACIO;
  }
  return largo > MENSAJE_MAX_CARACTERES ? MENSAJE_ERROR_LARGO : null;
}

export const RESPUESTA_ERROR_VACIA = 'Escribe una respuesta antes de enviar.';
export const RESPUESTA_ERROR_LARGA = 'La respuesta no puede pasar de 1000 caracteres.';

/** Como `errorDeMensaje`, con los textos de la respuesta del administrador (`HU29-V6`). */
export function errorDeRespuesta(texto: string): string | null {
  const error = errorDeMensaje(texto);
  if (error === null) {
    return null;
  }
  return error === MENSAJE_ERROR_VACIO ? RESPUESTA_ERROR_VACIA : RESPUESTA_ERROR_LARGA;
}
