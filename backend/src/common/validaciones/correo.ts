const MAXIMO = 254;
const FORMATO = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export const MENSAJE_CORREO_INVALIDO = 'El correo no tiene un formato válido.';

/** Formato estándar de correo, de hasta 254 caracteres. */
export function esCorreoValido(valor: unknown): boolean {
  return (
    typeof valor === 'string' && valor.length <= MAXIMO && FORMATO.test(valor)
  );
}
