import { FormControl } from '@angular/forms';
import {
  codigoReservaValido,
  correoCheckinValido,
  documentoCheckinValido,
  MENSAJE_CODIGO_FORMATO,
  MENSAJE_CODIGO_VACIO,
  MENSAJE_CORREO_FORMATO,
  MENSAJE_DOCUMENTO_FORMATO,
  MENSAJE_DOCUMENTO_VACIO,
  normalizarCodigoReserva,
  normalizarDocumentoCheckin,
} from './validadores-check-in';

const mensaje = (e: Record<string, { mensaje: string }> | null) =>
  e === null ? null : Object.values(e)[0].mensaje;

describe('validadores del check-in', () => {
  it('normalizarCodigoReserva: mayúsculas y sin espacios en los extremos', () => {
    expect(normalizarCodigoReserva(' r000123 ')).toBe('R000123');
  });

  it('normalizarDocumentoCheckin: mayúsculas, sin tildes, espacios ni guiones', () => {
    expect(normalizarDocumentoCheckin(' áb-12 345 ')).toBe('AB12345');
  });

  it.each([
    ['', MENSAJE_CODIGO_VACIO],
    ['   ', MENSAJE_CODIGO_VACIO],
    ['R123', MENSAJE_CODIGO_FORMATO],
    ['X000123', MENSAJE_CODIGO_FORMATO],
    ['R00012A', MENSAJE_CODIGO_FORMATO],
    ['r000123', null],
    [' R0001234 ', null],
  ])('código %j', (valor, esperado) => {
    const errores = codigoReservaValido(new FormControl(valor));
    expect(mensaje(errores as never)).toBe(esperado);
  });

  it.each([
    ['', MENSAJE_DOCUMENTO_VACIO],
    ['1234', MENSAJE_DOCUMENTO_FORMATO],
    ['1'.repeat(21), MENSAJE_DOCUMENTO_FORMATO],
    ['12$45', MENSAJE_DOCUMENTO_FORMATO],
    [' 1088000002 ', null],
    ['ab-123 45', null],
  ])('documento %j', (valor, esperado) => {
    expect(mensaje(documentoCheckinValido(new FormControl(valor)) as never)).toBe(esperado);
  });

  it.each([
    ['', MENSAJE_CORREO_FORMATO],
    ['camila.restrepo', MENSAJE_CORREO_FORMATO],
    ['a@b', MENSAJE_CORREO_FORMATO],
    [`${'a'.repeat(250)}@correo.co`, MENSAJE_CORREO_FORMATO],
    ['camila@correo.co', null],
  ])('correo %j', (valor, esperado) => {
    expect(mensaje(correoCheckinValido(new FormControl(valor)) as never)).toBe(esperado);
  });
});
