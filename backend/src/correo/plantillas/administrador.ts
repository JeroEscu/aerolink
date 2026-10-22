import { plantillaBase } from './base';

export const ASUNTO_BIENVENIDA_ADMINISTRADOR =
  'Tu cuenta de administrador en Aerolink';
export const ASUNTO_REENVIO_CLAVE = 'Tu nueva clave inicial de Aerolink';

function parrafosAcceso(correo: string, temporal: string): string[] {
  return [
    `Correo de acceso: ${correo}`,
    `Contraseña temporal: ${temporal}`,
    'Al ingresar por primera vez, completa tus datos, elige tu usuario y tu nueva contraseña.',
  ];
}

/**
 * Correo de bienvenida (CU-06): solo el enlace de ingreso, el correo de
 * acceso y la temporal; nunca el usuario provisional.
 */
export function plantillaBienvenidaAdministrador(
  urlIngreso: string,
  correo: string,
  temporal: string,
) {
  return {
    asunto: ASUNTO_BIENVENIDA_ADMINISTRADOR,
    html: plantillaBase({
      titulo: 'Te damos la bienvenida a Aerolink',
      parrafos: [
        'Root creó tu cuenta de administrador. Estas son tus credenciales temporales:',
        ...parrafosAcceso(correo, temporal),
      ],
      enlace: { texto: 'Ingresar a Aerolink', url: urlIngreso },
    }),
  };
}

/** Correo al reenviar la clave inicial (CU-06, flujo alternativo). La anterior deja de servir. */
export function plantillaReenvioClave(
  urlIngreso: string,
  correo: string,
  temporal: string,
) {
  return {
    asunto: ASUNTO_REENVIO_CLAVE,
    html: plantillaBase({
      titulo: 'Tu nueva clave inicial',
      parrafos: [
        'Generamos una nueva contraseña temporal para tu cuenta de administrador. La anterior ya no sirve.',
        ...parrafosAcceso(correo, temporal),
      ],
      enlace: { texto: 'Ingresar a Aerolink', url: urlIngreso },
    }),
  };
}
