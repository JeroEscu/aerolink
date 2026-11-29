import { plantillaBase } from '../correo/plantillas/base';

export const ASUNTO_RESPUESTA_MENSAJE =
  'Tienes una respuesta de un administrador';

/**
 * Correo de MS2: avisa de la respuesta y enlaza al panel de mensajes. No lleva el
 * texto de la respuesta. `urlMensajes` es `${FRONTEND_URL}/mensajes`.
 */
export function plantillaRespuestaMensaje(urlMensajes: string) {
  return {
    asunto: ASUNTO_RESPUESTA_MENSAJE,
    html: plantillaBase({
      titulo: 'Tienes una respuesta de un administrador',
      parrafos: [
        'Un administrador respondió el mensaje que enviaste desde Aerolink.',
        'Entra a tus mensajes para leer la respuesta.',
      ],
      enlace: { texto: 'Ver mis mensajes', url: urlMensajes },
    }),
  };
}
