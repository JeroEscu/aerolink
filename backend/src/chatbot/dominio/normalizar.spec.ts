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

  it.each([
    [
      'vuelos a Madrid por menos de 1.600.000',
      'vuelos a madrid por menos de 1600000',
    ],
    ['hasta $300.000', 'hasta $300000'],
    ['después de las 3:30 pm', 'despues de las 3:30 pm'],
    ['a las 15:00.', 'a las 15:00'],
    ['hasta 1,5 millones', 'hasta 1.5 millones'],
    ['hasta 1.5 Millones', 'hasta 1.5 millones'],
    ['entre 1,5 y 2 millones', 'entre 1.5 y 2 millones'],
    ['de 1,5 a 2,5 millones', 'de 1.5 a 2.5 millones'],
    ['1,5 y 2 pasajeros', '1 5 y 2 pasajeros'],
    ['VUELOS a Bogotá', 'vuelos a bogota'],
    ['Resumen: el 12.12.2026', 'resumen el 12 12 2026'],
    ['mide 3.5 metros', 'mide 3 5 metros'],
    ['a.m. y p.m.', 'a m y p m'],
  ])('para la búsqueda: %j da %j', (entrada, esperado) => {
    expect(normalizarTexto(entrada)).toBe(esperado);
  });

  it('«VUELOS a Bogotá» y «vuelos a bogota» dan lo mismo', () => {
    expect(normalizarTexto('VUELOS a Bogotá')).toBe(
      normalizarTexto('vuelos a bogota'),
    );
  });

  it('es idempotente con miles, decimales y horas', () => {
    const una = normalizarTexto('Hasta 1,5 millones o 160.000 a las 3:30 pm');
    expect(una).toBe('hasta 1.5 millones o 160000 a las 3:30 pm');
    expect(normalizarTexto(una)).toBe(una);
  });

  it('es idempotente', () => {
    const una = normalizarTexto('¿Cómo PAGO, señor?');
    expect(normalizarTexto(una)).toBe(una);
  });
});
