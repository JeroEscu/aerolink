/** De 4 a 30 caracteres ASCII; empieza y termina con letra o número. */
const EXPRESION_USUARIO = /^[a-z0-9][a-z0-9._-]{2,28}[a-z0-9]$/;
const RESERVADOS = ['root', 'admin', 'administrador'];
const PREFIJO_RESERVADO = 'adm_';

export const MENSAJE_USUARIO_INVALIDO =
  'El usuario debe tener de 4 a 30 caracteres: letras, números, punto, guion o guion bajo, y empezar y terminar con letra o número.';

/** Formato del usuario (sin mirar reservados). No distingue mayúsculas: se guarda en minúsculas. */
export function esUsuarioValido(valor: unknown): boolean {
  return (
    typeof valor === 'string' && EXPRESION_USUARIO.test(valor.toLowerCase())
  );
}

/** Palabras reservadas: `root`, `admin`, `administrador` y todo lo que empiece por `adm_`. */
export function esUsuarioReservado(valor: string): boolean {
  const minusculas = valor.toLowerCase();
  return (
    RESERVADOS.includes(minusculas) || minusculas.startsWith(PREFIJO_RESERVADO)
  );
}
