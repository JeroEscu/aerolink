import { TipoDocumento } from '../enums/tipo-documento.enum';

/** Reglas del número de documento según el tipo. */
const REGLAS: Record<TipoDocumento, { formato: RegExp; mensaje: string }> = {
  [TipoDocumento.CEDULA_CIUDADANIA]: {
    formato: /^\d{6,10}$/,
    mensaje: 'La cédula debe tener solo números, de 6 a 10 dígitos.',
  },
  [TipoDocumento.TARJETA_IDENTIDAD]: {
    formato: /^\d{10,11}$/,
    mensaje:
      'La tarjeta de identidad debe tener solo números, de 10 u 11 dígitos.',
  },
  [TipoDocumento.PASAPORTE]: {
    formato: /^[A-Z0-9]{6,9}$/,
    mensaje: 'El pasaporte debe tener de 6 a 9 letras o números.',
  },
  [TipoDocumento.OTRO]: {
    formato: /^[A-Z0-9]{5,20}$/,
    mensaje: 'El número de documento debe tener de 5 a 20 letras o números.',
  },
};

/** Se guarda en mayúsculas y sin espacios ni guiones. */
export function normalizarDocumento(valor: string): string {
  return valor.replace(/[\s-]/gu, '').toUpperCase();
}

/** Valida el número ya normalizado contra las reglas de su tipo. */
export function esDocumentoValido(
  tipo: TipoDocumento,
  normalizado: unknown,
): boolean {
  return (
    typeof normalizado === 'string' &&
    (REGLAS[tipo]?.formato.test(normalizado) ?? false)
  );
}

/** Mensaje de error en español para el tipo (genérico si el tipo no se conoce). */
export function mensajeDocumentoInvalido(tipo: unknown): string {
  return (
    REGLAS[tipo as TipoDocumento]?.mensaje ??
    'El número de documento no es válido.'
  );
}
