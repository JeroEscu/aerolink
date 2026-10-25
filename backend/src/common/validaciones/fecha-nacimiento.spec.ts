import {
  esFechaNacimientoValida,
  esMayorDeEdad,
  hoyEnColombia,
} from './fecha-nacimiento';

/** 2026-10-18 12:00 en Bogotá (UTC-5) = 17:00 UTC. */
const MEDIODIA = new Date('2026-10-18T17:00:00Z');

describe('fecha de nacimiento', () => {
  it('hoyEnColombia usa America/Bogota y no UTC', () => {
    // 01:00 UTC del 19 es todavía el 18 a las 20:00 en Bogotá.
    expect(hoyEnColombia(new Date('2026-10-19T01:00:00Z'))).toBe('2026-10-18');
    expect(hoyEnColombia(new Date('2026-10-19T05:00:00Z'))).toBe('2026-10-19');
  });

  it('acepta hoy', () => {
    expect(esFechaNacimientoValida('2026-10-18', MEDIODIA)).toBe(true);
  });

  it('rechaza mañana', () => {
    expect(esFechaNacimientoValida('2026-10-19', MEDIODIA)).toBe(false);
  });

  it('acepta exactamente 120 años y rechaza 120 años más un día', () => {
    expect(esFechaNacimientoValida('1906-10-18', MEDIODIA)).toBe(true);
    expect(esFechaNacimientoValida('1906-10-17', MEDIODIA)).toBe(false);
  });

  it('medianoche UTC frente a Bogotá: a las 01:00 UTC del 19 todavía es 18', () => {
    const noche = new Date('2026-10-19T01:00:00Z');
    expect(esFechaNacimientoValida('2026-10-18', noche)).toBe(true);
    expect(esFechaNacimientoValida('2026-10-19', noche)).toBe(false);
    expect(esFechaNacimientoValida('1906-10-18', noche)).toBe(true);
    expect(esFechaNacimientoValida('1906-10-17', noche)).toBe(false);
  });

  it('29 de febrero: el límite de 120 años pasa al 28 de febrero', () => {
    const bisiesto = new Date('2020-02-29T17:00:00Z');
    expect(esFechaNacimientoValida('1900-02-28', bisiesto)).toBe(true);
    expect(esFechaNacimientoValida('1900-02-27', bisiesto)).toBe(false);
  });

  it.each([
    '',
    '2000-13-01',
    '2000-02-30',
    '2001-02-29',
    '20000101',
    '01/01/2000',
    'ayer',
  ])('rechaza %j', (valor) => {
    expect(esFechaNacimientoValida(valor, MEDIODIA)).toBe(false);
  });

  it('acepta un 29 de febrero real', () => {
    expect(esFechaNacimientoValida('2000-02-29', MEDIODIA)).toBe(true);
  });

  it('rechaza lo que no es texto', () => {
    expect(esFechaNacimientoValida(20000101, MEDIODIA)).toBe(false);
    expect(esFechaNacimientoValida(undefined, MEDIODIA)).toBe(false);
  });
});

describe('esMayorDeEdad', () => {
  it('acepta quien cumple 18 años hoy', () => {
    expect(esMayorDeEdad('2008-10-18', MEDIODIA)).toBe(true);
  });

  it('rechaza quien los cumple mañana (un día antes)', () => {
    expect(esMayorDeEdad('2008-10-19', MEDIODIA)).toBe(false);
  });

  it('acepta a quien nació antes del límite', () => {
    expect(esMayorDeEdad('1990-05-20', MEDIODIA)).toBe(true);
    expect(esMayorDeEdad('2008-10-17', MEDIODIA)).toBe(true);
  });

  it('usa la fecha de Colombia y no la de UTC', () => {
    // 01:00 UTC del 19 todavía es el 18 en Bogotá.
    const noche = new Date('2026-10-19T01:00:00Z');
    expect(esMayorDeEdad('2008-10-18', noche)).toBe(true);
    expect(esMayorDeEdad('2008-10-19', noche)).toBe(false);
  });

  it('el 29 de febrero que no existe 18 años atrás pasa al 28', () => {
    const bisiesto = new Date('2024-02-29T17:00:00Z');
    expect(esMayorDeEdad('2006-02-28', bisiesto)).toBe(true);
    expect(esMayorDeEdad('2006-03-01', bisiesto)).toBe(false);
    // Hoy 29 de febrero de 2028: 18 años atrás sí existe (2010 no es bisiesto, pasa al 28).
    const otro = new Date('2028-02-29T17:00:00Z');
    expect(esMayorDeEdad('2010-02-28', otro)).toBe(true);
    expect(esMayorDeEdad('2010-03-01', otro)).toBe(false);
  });

  it('no evalúa la edad si la fecha no es válida', () => {
    expect(esMayorDeEdad('2999-01-01', MEDIODIA)).toBe(true);
    expect(esMayorDeEdad('1800-01-01', MEDIODIA)).toBe(true);
    expect(esMayorDeEdad('basura', MEDIODIA)).toBe(true);
    expect(esMayorDeEdad(undefined, MEDIODIA)).toBe(true);
  });
});
