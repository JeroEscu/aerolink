import { normalizarTexto } from '../normalizar';
import { leerPrecio } from './precio';
import { tokenizar } from './tokens';

function leer(texto: string) {
  const palabras = tokenizar(normalizarTexto(texto));
  const precio = leerPrecio(palabras);
  return {
    minimo: precio.precioMinimo,
    maximo: precio.precioMaximo,
    sinUsar: palabras.filter((p) => !p.usada).map((p) => p.texto),
  };
}

const precio = (texto: string) => {
  const { minimo, maximo } = leer(texto);
  return [minimo, maximo];
};

describe('leerPrecio: máximo', () => {
  it.each([
    ['menos de 500 mil', 500_000],
    ['hasta $300.000', 300_000],
    ['máximo 400k', 400_000],
    ['que no pase de 1 millón', 1_000_000],
    ['menos de 1.600.000', 1_600_000],
    ['por menos de 800000', 800_000],
    ['menor a 2 millones', 2_000_000],
    ['debajo de $250.000', 250_000],
    ['como mucho 300 mil pesos', 300_000],
    ['tope 700000 cop', 700_000],
    ['hasta 1,5 millones', 1_500_000],
    ['hasta 1.5 millones', 1_500_000],
    ['máximo $ 300000', 300_000],
    ['hasta cop 450000', 450_000],
    ['hasta 400 K', 400_000],
    ['hasta $500', 500],
  ])('%j da máximo %d', (texto, valor) => {
    expect(precio(texto)).toEqual([undefined, valor]);
  });
});

describe('leerPrecio: mínimo', () => {
  it.each([
    ['más de 200.000 pesos', 200_000],
    ['desde $150.000', 150_000],
    ['al menos 300 mil', 300_000],
    ['mínimo 1 millón', 1_000_000],
    ['mayor a 500k', 500_000],
    ['encima de 900000', 900_000],
    ['a partir de $200.000', 200_000],
  ])('%j da mínimo %d', (texto, valor) => {
    expect(precio(texto)).toEqual([valor, undefined]);
  });
});

describe('leerPrecio: intervalo', () => {
  it.each([
    ['entre 200k y 400k', 200_000, 400_000],
    ['de 300.000 a 600.000', 300_000, 600_000],
    ['entre 300 y 500 mil', 300_000, 500_000],
    ['entre $200.000 y $400.000', 200_000, 400_000],
    ['entre 1 y 2 millones', 1_000_000, 2_000_000],
    ['entre 1,5 y 2 millones', 1_500_000, 2_000_000],
    ['entre 1,5 y 2,5 millones', 1_500_000, 2_500_000],
    ['de 1,5 a 2 millones', 1_500_000, 2_000_000],
    ['de 1.5 a 2 millones', 1_500_000, 2_000_000],
    ['de 300 mil a 600 mil pesos', 300_000, 600_000],
    ['desde $150.000 hasta $300.000', 150_000, 300_000],
  ])('%j da %d a %d', (texto, minimo, maximo) => {
    expect(precio(texto)).toEqual([minimo, maximo]);
  });

  it('si el mínimo queda mayor que el máximo, se ignoran los dos', () => {
    expect(precio('entre 600k y 200k')).toEqual([undefined, undefined]);
    expect(precio('más de 800000 y menos de 300000')).toEqual([
      undefined,
      undefined,
    ]);
  });

  it('un mínimo y un máximo por separado', () => {
    expect(precio('más de 200 mil y menos de 500 mil')).toEqual([
      200_000, 500_000,
    ]);
  });
});

describe('leerPrecio: lo que no es precio', () => {
  it.each([
    'menos de 500',
    'hasta 5 horas',
    'desde 3',
    'entre 2 y 5',
    'de 3 a 5',
    'de 8 a 11',
    'vuelos a Madrid 500 mil',
    'vuelos a Madrid 1239',
    'menos de 100 dólares',
    'hasta 500 usd',
    'máximo 300 us',
    'menos de 3.5k',
    'hasta 1,5 mil',
    'entre 1,5 y 2 mil',
    'entre 1,5 y 2 pesos',
    'menos de 0 pesos',
    'menos de 100000000',
    'hasta 500 millones',
    'más de 3 horas',
    'mil pesos',
    'barato',
  ])('%j no da precio', (texto) => {
    expect(precio(texto)).toEqual([undefined, undefined]);
  });

  it('«menos de 800000» sí, aunque sin unidad', () => {
    expect(precio('menos de 800000')).toEqual([undefined, 800_000]);
    expect(precio('menos de 999')).toEqual([undefined, undefined]);
    expect(precio('menos de 1000')).toEqual([undefined, 1000]);
  });
});

describe('leerPrecio: palabras', () => {
  it('consume las del precio y deja las demás', () => {
    expect(leer('vuelos a madrid por menos de 500 mil pesos').sinUsar).toEqual([
      'vuelos',
      'a',
      'madrid',
      'por',
    ]);
    expect(leer('vuelos entre 200k y 400k a cali').sinUsar).toEqual([
      'vuelos',
      'a',
      'cali',
    ]);
  });

  it('un monto en dólares se consume sin dar precio', () => {
    expect(leer('vuelos hasta 100 dolares a cali').sinUsar).toEqual([
      'vuelos',
      'a',
      'cali',
    ]);
  });

  it('lo que no es precio queda sin usar', () => {
    expect(leer('desde 3').sinUsar).toEqual(['desde', '3']);
  });
});
