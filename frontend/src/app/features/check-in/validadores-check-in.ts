import { ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Validación solo para dar buena experiencia (ARQ-5): el backend valida siempre. Los mensajes son
 * los de `HU23-V2` y `HU23-V5`.
 */

export const MENSAJE_CODIGO_VACIO = 'Ingresa el código de reserva.';
export const MENSAJE_CODIGO_FORMATO = 'Escribe el código de tu reserva, por ejemplo R000123.';
export const MENSAJE_DOCUMENTO_VACIO = 'Ingresa el número de documento.';
export const MENSAJE_DOCUMENTO_FORMATO =
  'El número de documento debe tener de 5 a 20 letras o números.';
export const MENSAJE_CORREO_VACIO = 'Ingresa un correo válido, por ejemplo nombre@correo.com.';
export const MENSAJE_CORREO_FORMATO = 'Ingresa un correo válido, por ejemplo nombre@correo.com.';

const CODIGO_RESERVA = /^R\d{6,}$/;
const DOCUMENTO = /^[A-Z0-9]{5,20}$/;
const FORMATO_CORREO = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

const textoDe = (valor: unknown): string => (typeof valor === 'string' ? valor : '');
const error = (clave: string, mensaje: string): ValidationErrors => ({ [clave]: { mensaje } });

/** Código de reserva sin distinguir mayúsculas ni espacios de los extremos. */
export function normalizarCodigoReserva(valor: string): string {
  return valor.trim().toUpperCase();
}

/** Mayúsculas, sin tildes, espacios ni guiones (igual que el backend; es idempotente). */
export function normalizarDocumentoCheckin(valor: string): string {
  return valor.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s-]/g, '').toUpperCase();
}

export const codigoReservaValido: ValidatorFn = (control) => {
  const texto = textoDe(control.value).trim();
  if (texto === '') {
    return error('codigo', MENSAJE_CODIGO_VACIO);
  }
  return CODIGO_RESERVA.test(normalizarCodigoReserva(texto))
    ? null
    : error('codigo', MENSAJE_CODIGO_FORMATO);
};

export const documentoCheckinValido: ValidatorFn = (control) => {
  const texto = textoDe(control.value).trim();
  if (texto === '') {
    return error('documento', MENSAJE_DOCUMENTO_VACIO);
  }
  return DOCUMENTO.test(normalizarDocumentoCheckin(texto))
    ? null
    : error('documento', MENSAJE_DOCUMENTO_FORMATO);
};

export const correoCheckinValido: ValidatorFn = (control) => {
  const texto = textoDe(control.value).trim();
  if (texto === '') {
    return error('correo', MENSAJE_CORREO_VACIO);
  }
  return texto.length <= 254 && FORMATO_CORREO.test(texto)
    ? null
    : error('correo', MENSAJE_CORREO_FORMATO);
};
