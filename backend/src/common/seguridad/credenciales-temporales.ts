import { randomInt } from 'node:crypto';

/**
 * Alfabetos sin caracteres ambiguos (0 O o 1 l I), sin espacios y sin nada que
 * se escape en HTML (& < > " ') ni se copie mal (comillas invertidas): la
 * temporal viaja en un correo y se copia a mano.
 */
const MAYUSCULAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MINUSCULAS = 'abcdefghijkmnpqrstuvwxyz';
const DIGITOS = '23456789';
const ESPECIALES = '!#$%*+-=?@_';
const TODOS = MAYUSCULAS + MINUSCULAS + DIGITOS + ESPECIALES;

export const LONGITUD_CONTRASENA_TEMPORAL = 16;
export const PREFIJO_USUARIO_PROVISIONAL = 'adm_';
const ALFABETO_USUARIO = 'abcdefghijklmnopqrstuvwxyz0123456789';
const LONGITUD_SUFIJO_USUARIO = 8;

function elegir(alfabeto: string): string {
  return alfabeto[randomInt(alfabeto.length)];
}

/**
 * HU-6.8 / RNF-03. 16 caracteres con `node:crypto`: uno de cada clase, el resto
 * del alfabeto completo y una mezcla Fisher-Yates también con `randomInt`.
 */
export function generarContrasenaTemporal(): string {
  const caracteres = [
    elegir(MAYUSCULAS),
    elegir(MINUSCULAS),
    elegir(DIGITOS),
    elegir(ESPECIALES),
  ];
  while (caracteres.length < LONGITUD_CONTRASENA_TEMPORAL) {
    caracteres.push(elegir(TODOS));
  }
  for (let i = caracteres.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [caracteres[i], caracteres[j]] = [caracteres[j], caracteres[i]];
  }
  return caracteres.join('');
}

/** `adm_` más 8 caracteres `[a-z0-9]` (queda fuera de los usuarios elegibles). */
export function generarUsuarioProvisional(): string {
  let sufijo = '';
  for (let i = 0; i < LONGITUD_SUFIJO_USUARIO; i++) {
    sufijo += elegir(ALFABETO_USUARIO);
  }
  return PREFIJO_USUARIO_PROVISIONAL + sufijo;
}
