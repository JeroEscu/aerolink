/** Formato de los datos personales. Las funciones reciben el valor ya sin espacios sobrantes. */

const NOMBRE = /^[\p{Script=Latin} '’-]+$/u;
const TIENE_LETRA = /\p{Script=Latin}/u;
const CONTROL = /\p{Cc}/u;

export const MENSAJE_NOMBRES_INVALIDO =
  'Los nombres deben tener de 1 a 60 caracteres: letras, espacios, apóstrofo o guion.';
export const MENSAJE_APELLIDOS_INVALIDO =
  'Los apellidos deben tener de 1 a 60 caracteres: letras, espacios, apóstrofo o guion.';
export const MENSAJE_LUGAR_INVALIDO =
  'El lugar de nacimiento debe tener de 2 a 100 caracteres.';
export const MENSAJE_DIRECCION_INVALIDA =
  'La dirección de facturación debe tener de 5 a 150 caracteres.';
export const MENSAJE_GENERO_OTRO_INVALIDO =
  'Escribe el género, de 1 a 40 caracteres.';

function tieneLargo(valor: unknown, minimo: number, maximo: number): boolean {
  if (typeof valor !== 'string' || CONTROL.test(valor)) {
    return false;
  }
  const largo = [...valor].length;
  return largo >= minimo && largo <= maximo;
}

/** Nombres o apellidos: 1 a 60; letras con tildes y ñ, espacios, apóstrofo y guion. */
export function esNombrePersonaValido(valor: unknown): boolean {
  return (
    tieneLargo(valor, 1, 60) &&
    NOMBRE.test(valor as string) &&
    TIENE_LETRA.test(valor as string)
  );
}

/** Lugar de nacimiento: 2 a 100 caracteres. */
export function esLugarNacimientoValido(valor: unknown): boolean {
  return tieneLargo(valor, 2, 100);
}

/** Dirección de facturación: 5 a 150 caracteres. */
export function esDireccionValida(valor: unknown): boolean {
  return tieneLargo(valor, 5, 150);
}

/** Texto libre del género «Otro»: 1 a 40 caracteres. */
export function esGeneroOtroValido(valor: unknown): boolean {
  return tieneLargo(valor, 1, 40);
}
