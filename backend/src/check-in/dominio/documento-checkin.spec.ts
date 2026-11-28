import {
  documentosCoinciden,
  normalizarDocumentoCheckin,
} from './documento-checkin';

describe('normalizarDocumentoCheckin (CK13)', () => {
  it.each([
    [' 1088000002 ', '1088000002'],
    ['ab c-123', 'ABC123'],
    ['  pásaporte-Ñ1 ', 'PASAPORTEN1'],
    ['xyz\t987', 'XYZ987'],
    ['', ''],
  ])('%j → %j', (entrada, esperado) => {
    expect(normalizarDocumentoCheckin(entrada)).toBe(esperado);
  });

  it('documentosCoinciden ignora mayúsculas, tildes y espacios', () => {
    expect(documentosCoinciden('ab 12345', 'AB12345')).toBe(true);
    expect(documentosCoinciden('1088000002', '1088000003')).toBe(false);
  });
});
