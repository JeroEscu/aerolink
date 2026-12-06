import { MENSAJE_FECHA_FUERA_DE_HORIZONTE } from '../../../vuelos/dominio/horizonte';
import {
  MENSAJE_FECHA_NO_ENTENDIDA,
  MENSAJE_FECHA_PASADA,
} from '../fecha-chatbot';
import { normalizarTexto } from '../normalizar';
import { leerFechas } from './fechas';
import { tokenizar } from './tokens';

/** Jueves 10/12/2026, 10:00 en Colombia. */
const JUEVES = new Date('2026-12-10T15:00:00Z');
/** Sábado 12/12/2026. */
const SABADO = new Date('2026-12-12T15:00:00Z');
/** Domingo 13/12/2026. */
const DOMINGO = new Date('2026-12-13T15:00:00Z');
/** Lunes 14/12/2026. */
const LUNES = new Date('2026-12-14T15:00:00Z');

function leer(texto: string, ahora: Date = JUEVES) {
  const palabras = tokenizar(normalizarTexto(texto));
  const fechas = leerFechas(palabras, ahora);
  return {
    fechas,
    sinUsar: palabras.filter((p) => !p.usada).map((p) => p.texto),
  };
}

const fechas = (texto: string, ahora: Date = JUEVES) =>
  leer(texto, ahora).fechas;
const dia = (iso: string) => ({ desde: iso, hasta: iso });

describe('leerFechas: un día', () => {
  it.each([
    ['hoy', '2026-12-10'],
    ['mañana', '2026-12-11'],
    ['pasado mañana', '2026-12-12'],
    ['el viernes', '2026-12-11'],
    ['este viernes', '2026-12-11'],
    ['viernes', '2026-12-11'],
    ['el jueves', '2026-12-10'],
    ['el próximo viernes', '2026-12-18'],
    ['próximo viernes', '2026-12-18'],
    ['el viernes próximo', '2026-12-18'],
    ['el próximo lunes', '2026-12-14'],
    ['el próximo jueves', '2026-12-17'],
    ['el próximo domingo', '2026-12-20'],
    ['el sábado', '2026-12-12'],
    ['el miércoles', '2026-12-16'],
    ['12 de diciembre', '2026-12-12'],
    ['el 12 de diciembre', '2026-12-12'],
    ['12/12', '2026-12-12'],
    ['el 12/12', '2026-12-12'],
    ['12/12/2026', '2026-12-12'],
    ['12-12-2026', '2026-12-12'],
    ['5 de diciembre', '2027-12-05'],
    ['5/12', '2027-12-05'],
    ['5/1/27', '2027-01-05'],
    ['5/1/2027', '2027-01-05'],
    ['5 de enero', '2027-01-05'],
    ['5 de enero de 2027', '2027-01-05'],
    ['5 de enero del 2027', '2027-01-05'],
    ['10 de diciembre', '2026-12-10'],
    ['10/12/2027', '2027-12-10'],
  ])('%j da %s', (texto, esperado) => {
    expect(fechas(texto)).toEqual(dia(esperado));
  });

  it('consume las palabras de la fecha y deja las demás', () => {
    expect(leer('vuelos a cali el viernes en la tarde').sinUsar).toEqual([
      'vuelos',
      'a',
      'cali',
      'en',
      'la',
      'tarde',
    ]);
    expect(leer('tiquetes el 12 de diciembre a madrid').sinUsar).toEqual([
      'tiquetes',
      'a',
      'madrid',
    ]);
  });

  it('«mañana» precedida de «la» no es fecha', () => {
    expect(fechas('por la mañana')).toBeUndefined();
    expect(fechas('en la mañana')).toBeUndefined();
  });

  it('sin fecha devuelve undefined', () => {
    expect(fechas('vuelos a madrid')).toBeUndefined();
    expect(fechas('')).toBeUndefined();
    expect(fechas('el 12')).toBeUndefined();
    expect(fechas('de 3 a 5')).toBeUndefined();
  });

  it('con varias fechas vale la primera', () => {
    expect(fechas('mañana o el viernes')).toEqual(dia('2026-12-11'));
  });
});

describe('leerFechas: rangos', () => {
  it.each([
    ['del 12 al 15 de diciembre', '2026-12-12', '2026-12-15'],
    ['entre el 12 y el 15', '2026-12-12', '2026-12-15'],
    ['entre el 12 y el 15 de diciembre', '2026-12-12', '2026-12-15'],
    ['del 12 al 15', '2026-12-12', '2026-12-15'],
    ['del 20 de diciembre al 3 de enero', '2026-12-20', '2027-01-03'],
    ['del 2 al 5 de enero', '2027-01-02', '2027-01-05'],
    ['del 12 al 15 de diciembre de 2026', '2026-12-12', '2026-12-15'],
    ['esta semana', '2026-12-10', '2026-12-13'],
    ['la próxima semana', '2026-12-14', '2026-12-20'],
    ['próxima semana', '2026-12-14', '2026-12-20'],
    ['la semana próxima', '2026-12-14', '2026-12-20'],
    ['la semana que viene', '2026-12-14', '2026-12-20'],
    ['el fin de semana', '2026-12-12', '2026-12-13'],
    ['este fin de semana', '2026-12-12', '2026-12-13'],
    ['este finde', '2026-12-12', '2026-12-13'],
    ['finde', '2026-12-12', '2026-12-13'],
  ])('%j da %s a %s', (texto, desde, hasta) => {
    expect(fechas(texto)).toEqual({ desde, hasta });
  });

  it('un inicio ya pasado se recorta a hoy, sin mensaje', () => {
    expect(fechas('del 1 al 15 de diciembre')).toEqual({
      desde: '2026-12-10',
      hasta: '2026-12-15',
    });
    expect(fechas('del 1 al 15')).toEqual({
      desde: '2026-12-10',
      hasta: '2026-12-15',
    });
  });

  it('un final pasado dice que ya pasó', () => {
    expect(fechas('del 1 al 5')).toMatchObject({ motivo: 'PASADA' });
    expect(fechas('entre el 1 y el 5')).toMatchObject({
      error: MENSAJE_FECHA_PASADA,
    });
    expect(fechas('del 1 al 5 de diciembre de 2026')).toMatchObject({
      motivo: 'PASADA',
    });
  });

  it('un rango sin año toma el año de su fecha final', () => {
    expect(fechas('del 1 al 5 de diciembre')).toEqual({
      desde: '2027-12-01',
      hasta: '2027-12-05',
    });
  });

  it('un final fuera del horizonte da el mensaje del horizonte', () => {
    expect(fechas('del 5 al 20 de diciembre de 2027')).toEqual({
      error: MENSAJE_FECHA_FUERA_DE_HORIZONTE,
      motivo: 'HORIZONTE',
    });
  });

  it('un rango invertido o inexistente no se entiende', () => {
    expect(fechas('del 15 al 12 de diciembre')).toEqual({
      error: MENSAJE_FECHA_NO_ENTENDIDA,
      motivo: 'FORMATO',
    });
    expect(fechas('del 28 al 31 de febrero')).toMatchObject({
      motivo: 'FORMATO',
    });
  });

  it('el fin de semana un sábado es hoy y mañana; un domingo, solo hoy', () => {
    expect(fechas('el fin de semana', SABADO)).toEqual({
      desde: '2026-12-12',
      hasta: '2026-12-13',
    });
    expect(fechas('este finde', DOMINGO)).toEqual(dia('2026-12-13'));
  });

  it('esta semana: un domingo es solo hoy; un lunes, hasta el domingo', () => {
    expect(fechas('esta semana', DOMINGO)).toEqual(dia('2026-12-13'));
    expect(fechas('esta semana', LUNES)).toEqual({
      desde: '2026-12-14',
      hasta: '2026-12-20',
    });
    expect(fechas('esta semana', SABADO)).toEqual({
      desde: '2026-12-12',
      hasta: '2026-12-13',
    });
  });

  it('la próxima semana desde un domingo o un lunes es la siguiente', () => {
    expect(fechas('la próxima semana', DOMINGO)).toEqual({
      desde: '2026-12-14',
      hasta: '2026-12-20',
    });
    expect(fechas('la próxima semana', LUNES)).toEqual({
      desde: '2026-12-21',
      hasta: '2026-12-27',
    });
  });

  it('el día de la semana desde otro día', () => {
    expect(fechas('el lunes', LUNES)).toEqual(dia('2026-12-14'));
    expect(fechas('el próximo lunes', LUNES)).toEqual(dia('2026-12-21'));
    expect(fechas('el próximo viernes', LUNES)).toEqual(dia('2026-12-25'));
    expect(fechas('el próximo viernes', SABADO)).toEqual(dia('2026-12-18'));
    expect(fechas('el próximo viernes', DOMINGO)).toEqual(dia('2026-12-18'));
    expect(fechas('el próximo lunes', DOMINGO)).toEqual(dia('2026-12-14'));
    expect(fechas('este viernes', SABADO)).toEqual(dia('2026-12-18'));
    expect(fechas('el viernes', DOMINGO)).toEqual(dia('2026-12-18'));
    expect(fechas('el domingo', DOMINGO)).toEqual(dia('2026-12-13'));
  });

  it('consume las palabras del rango', () => {
    expect(
      leer('vuelos a madrid del 12 al 15 de diciembre en la tarde').sinUsar,
    ).toEqual(['vuelos', 'a', 'madrid', 'en', 'la', 'tarde']);
    expect(leer('vuelos la próxima semana a cali').sinUsar).toEqual([
      'vuelos',
      'a',
      'cali',
    ]);
  });
});

describe('leerFechas: fechas que no sirven', () => {
  it('pasada', () => {
    expect(fechas('el 1/12/2026')).toEqual({
      error: MENSAJE_FECHA_PASADA,
      motivo: 'PASADA',
    });
    expect(fechas('9/12/2026')).toMatchObject({ motivo: 'PASADA' });
  });

  it('fuera del horizonte', () => {
    expect(fechas('el 11/12/2027')).toEqual({
      error: MENSAJE_FECHA_FUERA_DE_HORIZONTE,
      motivo: 'HORIZONTE',
    });
    expect(fechas('12 de diciembre de 2028')).toMatchObject({
      motivo: 'HORIZONTE',
    });
  });

  it('inexistente', () => {
    expect(fechas('31/02/2027')).toEqual({
      error: MENSAJE_FECHA_NO_ENTENDIDA,
      motivo: 'FORMATO',
    });
    expect(fechas('31 de febrero')).toMatchObject({ motivo: 'FORMATO' });
    expect(fechas('45/13/2026')).toMatchObject({ motivo: 'FORMATO' });
  });

  it('la fecha que no sirve también se consume', () => {
    expect(leer('vuelos el 1/12/2026').sinUsar).toEqual(['vuelos']);
  });
});
