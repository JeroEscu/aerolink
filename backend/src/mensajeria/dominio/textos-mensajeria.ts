import {
  EXTRACTO_MAX_CARACTERES,
  MENSAJE_MAX_CARACTERES,
} from '../constantes-mensajeria';

export const MENSAJE_ESCRIBE_UN_MENSAJE = 'Escribe un mensaje antes de enviar.';
export const MENSAJE_MENSAJE_LARGO = `El mensaje no puede pasar de ${MENSAJE_MAX_CARACTERES} caracteres.`;
export const MENSAJE_LIMITE_PENDIENTES =
  'Espera la respuesta de un administrador';
export const MENSAJE_NO_EXISTE = 'El mensaje no existe';

/** 409 de MS3: nombra a quien respondió primero (clarificación 9.2). */
export const mensajeYaRespondido = (nombre: string): string =>
  `Este mensaje ya fue respondido por ${nombre}`;

/** Cuenta caracteres como la base (`char_length`): por puntos de código, no por unidades UTF-16. */
export const largoEnCaracteres = (texto: string): number => [...texto].length;

/** Nombres y apellidos completos, sin espacios sobrantes (clarificación 9.2). */
export function nombreCompleto(
  nombres: string | null | undefined,
  apellidos: string | null | undefined,
): string {
  return [nombres, apellidos]
    .map((parte) => (parte ?? '').trim())
    .filter((parte) => parte !== '')
    .join(' ');
}

/**
 * Inicio del texto para la bandeja: los saltos de línea y espacios repetidos
 * pasan a un espacio y se corta en `max` caracteres (por puntos de código, sin
 * partir un emoji). Los puntos suspensivos los pone el frontend según el ancho.
 */
export function extractoMensaje(
  contenido: string,
  max: number = EXTRACTO_MAX_CARACTERES,
): string {
  const plano = contenido.replace(/\s+/g, ' ').trim();
  return [...plano].slice(0, max).join('');
}
