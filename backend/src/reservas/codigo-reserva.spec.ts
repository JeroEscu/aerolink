import { formatearCodigoReserva } from './codigo-reserva';

describe('formatearCodigoReserva', () => {
  it.each([
    [1, 'R000001'],
    [123, 'R000123'],
    [999999, 'R999999'],
    [1234567, 'R1234567'],
  ])('%d => %s', (numero, esperado) => {
    expect(formatearCodigoReserva(numero)).toBe(esperado);
  });
});
