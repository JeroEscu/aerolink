import { BotonChatbot } from '../modelos/chatbot';

/**
 * Copia de `CHATBOT_MAX_CARACTERES` del backend (`chatbot/constantes-chatbot.ts`) y de la regla de
 * longitud, con la misma tabla de casos (DB6). El backend valida siempre; esto es solo experiencia.
 */
export const CHATBOT_MAX_CARACTERES = 300;

export const CHATBOT_ERROR_VACIO = 'Escribe un mensaje antes de enviar.';
export const CHATBOT_ERROR_LARGO = `El mensaje no puede pasar de ${CHATBOT_MAX_CARACTERES} caracteres.`;
export const CHATBOT_ERROR_LIMITE =
  'Estás enviando mensajes muy rápido. Espera unos segundos y vuelve a intentarlo.';
export const CHATBOT_ERROR_RED = 'No pudimos responder. Revisa tu conexión e inténtalo de nuevo.';

/** Código del 429 del límite por IP (formato único de errores). */
export const CODIGO_DEMASIADAS_SOLICITUDES = 'DEMASIADAS_SOLICITUDES';

export const CHATBOT_SALUDO =
  '¡Hola! Soy el asistente de Aerolink. Puedo informarte y guiarte por el sitio. No reservo, no pago ni consulto tus compras.';
export const CHATBOT_PREGUNTA_MENU = '¿Con qué te ayudo?';

export interface OpcionMenu {
  boton: BotonChatbot;
  texto: string;
  icono: string;
}

/** Los 5 botones del menú, en el orden de `HU26-V1`. */
export const OPCIONES_MENU: readonly OpcionMenu[] = [
  { boton: 'BUSCAR_VUELOS', texto: 'Buscar vuelos', icono: 'search' },
  { boton: 'RESERVAR_Y_COMPRAR', texto: 'Cómo reservar y comprar', icono: 'shopping_cart' },
  { boton: 'PROMOCIONES', texto: 'Promociones', icono: 'sell' },
  { boton: 'PLAZOS', texto: 'Plazos y límites', icono: 'hourglass_top' },
  { boton: 'PAGOS', texto: 'Pagos', icono: 'payments' },
];

/** Caracteres (puntos de código) del texto, igual que el backend: un emoji cuenta 1. */
export function longitudChatbot(texto: string): number {
  return [...texto].length;
}

/** Error de longitud tras quitar los espacios de los extremos (como el backend), o null si es válido. */
export function errorDeChatbot(texto: string): string | null {
  const largo = longitudChatbot(texto.trim());
  if (largo === 0) {
    return CHATBOT_ERROR_VACIO;
  }
  return largo > CHATBOT_MAX_CARACTERES ? CHATBOT_ERROR_LARGO : null;
}
