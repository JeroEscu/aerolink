const MINIMO = 8;
const MAXIMO = 64;

export const MENSAJE_CONTRASENA_INVALIDA =
  'La contraseña debe tener de 8 a 64 caracteres, con mayúscula, minúscula, número y un carácter especial, y sin caracteres de control.';

/**
 * La longitud cuenta puntos de código; mayúscula y minúscula
 * son Unicode (la Ñ cuenta como mayúscula); el espacio cuenta como especial.
 */
export function esContrasenaValida(valor: unknown): boolean {
  if (typeof valor !== 'string') {
    return false;
  }
  const longitud = [...valor].length;
  if (longitud < MINIMO || longitud > MAXIMO) {
    return false;
  }
  return (
    /\p{Lu}/u.test(valor) &&
    /\p{Ll}/u.test(valor) &&
    /\p{Nd}/u.test(valor) &&
    /[^\p{L}\p{N}]/u.test(valor) &&
    !/\p{Cc}/u.test(valor)
  );
}
