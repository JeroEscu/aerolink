import { plantillaBase } from './base';

export const ASUNTO_RECUPERACION = 'Restablece tu contraseña de Aerolink';

/**
 * Correo con el enlace de recuperación (CU-03). `url` ya trae el token; la
 * plantilla base escapa todo lo que inserta.
 */
export function plantillaRecuperacion(url: string, minutosVigencia = 60) {
  return {
    asunto: ASUNTO_RECUPERACION,
    html: plantillaBase({
      titulo: 'Restablece tu contraseña',
      parrafos: [
        'Recibimos una solicitud para restablecer la contraseña de tu cuenta de Aerolink.',
        `El enlace vence en ${minutosVigencia} minutos y solo se puede usar una vez.`,
        'Si no lo solicitaste, ignora este correo: tu contraseña no cambiará.',
      ],
      enlace: { texto: 'Restablecer contraseña', url },
    }),
  };
}
