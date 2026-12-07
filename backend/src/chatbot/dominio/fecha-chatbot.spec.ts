import { MENSAJE_FECHA_FUERA_DE_HORIZONTE } from '../../vuelos/dominio/horizonte';
import {
  fechaConAnioImplicito,
  fechaIso,
  leerFecha,
  MENSAJE_FECHA_NO_ENTENDIDA,
  MENSAJE_FECHA_PASADA,
  validarFecha,
} from './fecha-chatbot';

/** 29/11/2026, 10:00 en Colombia. */
const AHORA = new Date('2026-11-29T15:00:00Z');

describe('leerFecha (8.5)', () => {
  it.each([
    ['12/12/2026', '2026-12-12'],
    ['1/2/2027', '2027-02-01'],
    ['01/02/2027', '2027-02-01'],
    ['12-12-2026', '2026-12-12'],
    ['1-2-2027', '2027-02-01'],
    ['  12/12/2026  ', '2026-12-12'],
    ['29/11/2026', '2026-11-29'],
    ['28/02/2027', '2027-02-28'],
  ])('«%s» es %s', (texto, iso) => {
    expect(leerFecha(texto, AHORA)).toEqual({ fecha: iso });
  });

  it.each([
    ['hoy', '2026-11-29'],
    ['Hoy', '2026-11-29'],
    ['mañana', '2026-11-30'],
    ['MAÑANA', '2026-11-30'],
    ['manana', '2026-11-30'],
  ])('«%s» es %s', (texto, iso) => {
    expect(leerFecha(texto, AHORA)).toEqual({ fecha: iso });
  });

  it('usa la fecha de Colombia, no la de UTC', () => {
    // 22:00 del 29 en Colombia = 03:00 UTC del 30.
    const tarde = new Date('2026-11-30T03:00:00Z');
    expect(leerFecha('hoy', tarde)).toEqual({ fecha: '2026-11-29' });
    expect(leerFecha('mañana', tarde)).toEqual({ fecha: '2026-11-30' });
    expect(leerFecha('29/11/2026', tarde)).toEqual({ fecha: '2026-11-29' });
  });

  it.each([
    ['31/02/2027'],
    ['31/11/2026'],
    ['0/12/2026'],
    ['12/13/2026'],
    ['12/12/26'],
    ['12/12'],
    ['pronto'],
    ['12/12/2026 por la tarde'],
    ['2026-12-12'],
    [''],
  ])('«%s» no se entiende', (texto) => {
    expect(leerFecha(texto, AHORA)).toEqual({
      error: MENSAJE_FECHA_NO_ENTENDIDA,
      motivo: 'FORMATO',
    });
  });

  it('una fecha pasada (ayer) da el mensaje de fecha pasada', () => {
    expect(leerFecha('28/11/2026', AHORA)).toEqual({
      error: MENSAJE_FECHA_PASADA,
      motivo: 'PASADA',
    });
    expect(leerFecha('1/1/2020', AHORA)).toMatchObject({ motivo: 'PASADA' });
  });

  it('el día 365 es válido y el 366 da el mensaje del horizonte', () => {
    expect(leerFecha('29/11/2027', AHORA)).toEqual({ fecha: '2027-11-29' });
    expect(leerFecha('30/11/2027', AHORA)).toEqual({
      error: MENSAJE_FECHA_FUERA_DE_HORIZONTE,
      motivo: 'HORIZONTE',
    });
    expect(MENSAJE_FECHA_FUERA_DE_HORIZONTE).toBe(
      'La fecha debe estar entre hoy y dentro de 365 días.',
    );
  });

  it('los mensajes son los del plan', () => {
    expect(MENSAJE_FECHA_NO_ENTENDIDA).toBe(
      'No entendí la fecha. Escríbela como 12/12/2026, «hoy» o «mañana», o elige «Omitir fecha».',
    );
    expect(MENSAJE_FECHA_PASADA).toBe(
      'Esa fecha ya pasó. Escribe otra o elige «Omitir fecha».',
    );
  });
});

describe('validarFecha, fechaIso y fechaConAnioImplicito', () => {
  it('validarFecha acepta de hoy al horizonte y explica el resto', () => {
    expect(validarFecha('2026-11-29', AHORA)).toEqual({ fecha: '2026-11-29' });
    expect(validarFecha('2027-11-29', AHORA)).toEqual({ fecha: '2027-11-29' });
    expect(validarFecha('2026-11-28', AHORA)).toEqual({
      error: MENSAJE_FECHA_PASADA,
      motivo: 'PASADA',
    });
    expect(validarFecha('2027-11-30', AHORA)).toEqual({
      error: MENSAJE_FECHA_FUERA_DE_HORIZONTE,
      motivo: 'HORIZONTE',
    });
  });

  it('fechaIso devuelve la fecha o undefined si no existe', () => {
    expect(fechaIso(5, 1, 2027)).toBe('2027-01-05');
    expect(fechaIso(31, 2, 2027)).toBeUndefined();
    expect(fechaIso(29, 2, 2028)).toBe('2028-02-29');
    expect(fechaIso(0, 1, 2027)).toBeUndefined();
  });

  it('fechaConAnioImplicito usa este año o el siguiente si ya pasó', () => {
    expect(fechaConAnioImplicito(12, 12, AHORA)).toBe('2026-12-12');
    expect(fechaConAnioImplicito(29, 11, AHORA)).toBe('2026-11-29');
    expect(fechaConAnioImplicito(28, 11, AHORA)).toBe('2027-11-28');
    expect(fechaConAnioImplicito(31, 2, AHORA)).toBeUndefined();
  });
});
