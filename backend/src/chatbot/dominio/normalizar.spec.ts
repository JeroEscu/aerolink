import { normalizarTexto } from './normalizar';

describe('normalizarTexto', () => {
  it.each([
    ['¿CUÁNTO dura una reserva?', 'cuanto dura una reserva'],
    ['Medellín', 'medellin'],
    ['San Andrés', 'san andres'],
    ['MAÑANA', 'manana'],
    ['Año nuevo', 'ano nuevo'],
    ['¡Hola, buenas tardes!', 'hola buenas tardes'],
    ['«vuelos»: "de" (Cali); a. b', 'vuelos de cali a b'],
    ['  muchos   espacios \n\t y saltos  ', 'muchos espacios y saltos'],
    ['Check-in', 'check in'],
    ['quiero hacer el CHECK-IN ahora', 'quiero hacer el check in ahora'],
    ['', ''],
    ['¿?', ''],
  ])('%j da %j', (entrada, esperado) => {
    expect(normalizarTexto(entrada)).toBe(esperado);
  });

  it('conserva barras y guiones de las fechas', () => {
    expect(normalizarTexto('El 12/12/2026 o 1-2-2027.')).toBe(
      'el 12/12/2026 o 1-2-2027',
    );
  });

  it('es idempotente', () => {
    const una = normalizarTexto('¿Cómo PAGO, señor?');
    expect(normalizarTexto(una)).toBe(una);
  });
});
