import * as argon2 from 'argon2';

/** Hash argon2id en formato PHC (cabe en VARCHAR(255)). */
export function generarHash(contrasena: string): Promise<string> {
  return argon2.hash(contrasena, { type: argon2.argon2id });
}

/** Verifica sin lanzar: un hash ilegible cuenta como contraseña incorrecta. */
export async function verificar(
  hash: string,
  contrasena: string,
): Promise<boolean> {
  try {
    return await argon2.verify(hash, contrasena);
  } catch {
    return false;
  }
}
