import { Clase } from '../../../common/enums/clase.enum';
import { TipoVuelo } from '../../../common/enums/tipo-vuelo.enum';
import { normalizarTexto } from '../normalizar';
import {
  leerBarato,
  leerClase,
  leerCodigo,
  leerDuracion,
  leerIdaYVuelta,
  leerTipo,
} from './filtros';
import { tokenizar } from './tokens';

const palabras = (texto: string) => tokenizar(normalizarTexto(texto));
const sinUsar = (p: ReturnType<typeof palabras>) =>
  p.filter((x) => !x.usada).map((x) => x.texto);

describe('leerDuracion', () => {
  it.each([
    ['máximo 5 horas', 5],
    ['menos de 5 horas', 5],
    ['que no dure más de 5 horas', 5],
    ['máximo 5h', 5],
    ['máximo 5 h', 5],
    ['máximo 24 horas', 24],
    ['máximo 1 hora', 1],
    ['maximo de 8 horas', 8],
  ])('%j da %d', (texto, valor) => {
    expect(leerDuracion(palabras(texto))).toBe(valor);
  });

  it.each([
    'más de 3 horas',
    'entre 2 y 4 horas',
    '2 horas y media',
    'máximo 2 horas y media',
    'corto',
    'vuelos cortos',
    'máximo 25 horas',
    'máximo 0 horas',
    'máximo 5',
    'menos de 500 mil',
    'por 5 horas',
  ])('%j se ignora', (texto) => {
    expect(leerDuracion(palabras(texto))).toBeUndefined();
  });

  it('consume lo que ignora y lo que usa', () => {
    const p = palabras('vuelos más de 3 horas a cali');
    leerDuracion(p);
    expect(sinUsar(p)).toEqual(['vuelos', 'a', 'cali']);
    const q = palabras('vuelos entre 2 y 4 horas');
    leerDuracion(q);
    expect(sinUsar(q)).toEqual(['vuelos']);
    const r = palabras('2 horas y media');
    leerDuracion(r);
    expect(sinUsar(r)).toEqual([]);
  });

  it('«entre 200 mil y 400 mil» no es una duración y queda para el precio', () => {
    const p = palabras('entre 200 mil y 400 mil');
    expect(leerDuracion(p)).toBeUndefined();
    expect(sinUsar(p)).toEqual(['entre', '200', 'mil', 'y', '400', 'mil']);
  });
});

describe('leerCodigo', () => {
  it.each([
    ['vuelo 1239', 1239],
    ['código 1239', 1239],
    ['número 1239', 1239],
    ['#1239', 1239],
    ['# 1239', 1239],
    ['quiero el vuelo #7', 7],
  ])('%j da %d', (texto, valor) => {
    expect(leerCodigo(palabras(texto))).toEqual({ codigo: valor });
  });

  it.each([
    'vuelos a Madrid 1239',
    '1239',
    'vuelo',
    'vuelos 1239',
    'vuelo 0',
    'vuelo 1234567890',
    'vuelo 12/12',
    '#abc',
  ])('%j no trae código', (texto) => {
    expect(leerCodigo(palabras(texto))).toBeUndefined();
  });

  it('consume la palabra clave y el número', () => {
    const p = palabras('quiero el vuelo 1239 hoy');
    leerCodigo(p);
    expect(sinUsar(p)).toEqual(['quiero', 'el', 'hoy']);
  });
});

describe('leerClase', () => {
  it.each([
    ['en económica', Clase.ECONOMICA],
    ['turista', Clase.ECONOMICA],
    ['coach', Clase.ECONOMICA],
    ['básica', Clase.ECONOMICA],
    ['estándar', Clase.ECONOMICA],
    ['un vuelo normal', Clase.ECONOMICA],
    ['sencilla', Clase.ECONOMICA],
    ['primera', Clase.PRIMERA],
    ['primera clase', Clase.PRIMERA],
    ['first', Clase.PRIMERA],
    ['first class', Clase.PRIMERA],
    ['PRIMERA CLASE', Clase.PRIMERA],
  ])('%j da %s', (texto, clase) => {
    expect(leerClase(palabras(texto))).toBe(clase);
  });

  it.each([
    'primera vez',
    'la primera vez que viajo',
    'vuelos a madrid',
    'normales',
  ])('%j no es una clase', (texto) => {
    expect(leerClase(palabras(texto))).toBeUndefined();
  });

  it('«primera clase» se consume completa', () => {
    const p = palabras('vuelos en primera clase a cali');
    leerClase(p);
    expect(sinUsar(p)).toEqual(['vuelos', 'en', 'a', 'cali']);
  });
});

describe('leerTipo', () => {
  it.each([
    ['nacional', TipoVuelo.NACIONAL],
    ['vuelos domésticos', TipoVuelo.NACIONAL],
    ['interno', TipoVuelo.NACIONAL],
    ['dentro del país', TipoVuelo.NACIONAL],
    ['internacional', TipoVuelo.INTERNACIONAL],
    ['al exterior', TipoVuelo.INTERNACIONAL],
    ['fuera del país', TipoVuelo.INTERNACIONAL],
  ])('%j da %s', (texto, tipo) => {
    expect(leerTipo(palabras(texto))).toBe(tipo);
  });

  it('«internacional» no se confunde con «nacional»', () => {
    expect(leerTipo(palabras('vuelos internacionales'))).toBe(
      TipoVuelo.INTERNACIONAL,
    );
  });

  it.each(['vuelos a madrid', 'al país', 'del exterior'])(
    '%j no es un tipo',
    (texto) => {
      expect(leerTipo(palabras(texto))).toBeUndefined();
    },
  );
});

describe('leerBarato e leerIdaYVuelta', () => {
  it('«barato» y «baratos»', () => {
    expect(leerBarato(palabras('vuelos baratos'))).toBe(true);
    expect(leerBarato(palabras('el más barato'))).toBe(true);
    expect(leerBarato(palabras('vuelos caros'))).toBe(false);
    expect(leerBarato(palabras('baraton'))).toBe(false);
  });

  it('«ida y vuelta»', () => {
    const p = palabras('ida y vuelta de pereira');
    expect(leerIdaYVuelta(p)).toBe(true);
    expect(sinUsar(p)).toEqual(['de', 'pereira']);
    expect(leerIdaYVuelta(palabras('solo ida'))).toBe(false);
  });
});
