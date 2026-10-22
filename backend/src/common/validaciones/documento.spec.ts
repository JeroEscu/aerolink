import { TipoDocumento } from '../enums/tipo-documento.enum';
import {
  esDocumentoValido,
  mensajeDocumentoInvalido,
  normalizarDocumento,
} from './documento';

describe('documento', () => {
  it('normaliza a mayúsculas sin espacios ni guiones', () => {
    expect(normalizarDocumento(' ab-12 34 cd ')).toBe('AB1234CD');
    expect(normalizarDocumento('1.234')).toBe('1.234');
  });

  it.each([
    [TipoDocumento.CEDULA_CIUDADANIA, '12345', false],
    [TipoDocumento.CEDULA_CIUDADANIA, '123456', true],
    [TipoDocumento.CEDULA_CIUDADANIA, '1234567890', true],
    [TipoDocumento.CEDULA_CIUDADANIA, '12345678901', false],
    [TipoDocumento.CEDULA_CIUDADANIA, '12345A', false],
    [TipoDocumento.TARJETA_IDENTIDAD, '123456789', false],
    [TipoDocumento.TARJETA_IDENTIDAD, '1234567890', true],
    [TipoDocumento.TARJETA_IDENTIDAD, '12345678901', true],
    [TipoDocumento.TARJETA_IDENTIDAD, '123456789012', false],
    [TipoDocumento.TARJETA_IDENTIDAD, '12345X7890', false],
    [TipoDocumento.PASAPORTE, 'AB123', false],
    [TipoDocumento.PASAPORTE, 'AB1234', true],
    [TipoDocumento.PASAPORTE, 'AB1234567', true],
    [TipoDocumento.PASAPORTE, 'AB12345678', false],
    [TipoDocumento.PASAPORTE, 'AB12_4', false],
    [TipoDocumento.OTRO, 'AB12', false],
    [TipoDocumento.OTRO, 'AB123', true],
    [TipoDocumento.OTRO, 'A'.repeat(20), true],
    [TipoDocumento.OTRO, 'A'.repeat(21), false],
    [TipoDocumento.OTRO, 'ÑANDÚ12', false],
  ])('%s con %s -> %s', (tipo, numero, esperado) => {
    expect(esDocumentoValido(tipo, numero)).toBe(esperado);
  });

  it('rechaza lo que no es texto', () => {
    expect(esDocumentoValido(TipoDocumento.OTRO, 12345)).toBe(false);
  });

  it('da un mensaje en español por tipo y uno genérico si el tipo no existe', () => {
    expect(mensajeDocumentoInvalido(TipoDocumento.PASAPORTE)).toMatch(
      /pasaporte/i,
    );
    expect(mensajeDocumentoInvalido('XYZ')).toBe(
      'El número de documento no es válido.',
    );
  });
});
