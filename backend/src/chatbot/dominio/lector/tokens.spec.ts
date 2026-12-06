import {
  coincide,
  enteroDe,
  libre,
  marcar,
  primeraCoincidencia,
  tokenizar,
} from './tokens';

describe('tokenizar', () => {
  it('parte por espacios', () => {
    expect(tokenizar('vuelos a madrid').map((p) => p.texto)).toEqual([
      'vuelos',
      'a',
      'madrid',
    ]);
  });

  it('separa flechas y guiones, pero no los de una fecha', () => {
    expect(tokenizar('pereira->madrid').map((p) => p.texto)).toEqual([
      'pereira',
      '->',
      'madrid',
    ]);
    expect(tokenizar('pereira-madrid').map((p) => p.texto)).toEqual([
      'pereira',
      '-',
      'madrid',
    ]);
    expect(tokenizar('pereira - madrid').map((p) => p.texto)).toEqual([
      'pereira',
      '-',
      'madrid',
    ]);
    expect(tokenizar('el 5-1-27').map((p) => p.texto)).toEqual([
      'el',
      '5-1-27',
    ]);
  });

  it('un texto vacío no tiene palabras', () => {
    expect(tokenizar('')).toEqual([]);
  });
});

describe('uso de las palabras', () => {
  it('marcar y libre', () => {
    const p = tokenizar('uno dos tres');
    marcar(p, 1, 2);
    expect(libre(p, 0)).toBe('uno');
    expect(libre(p, 1)).toBeUndefined();
    expect(libre(p, 5)).toBeUndefined();
    expect(libre(p, -1)).toBeUndefined();
  });

  it('coincide exige palabras libres y seguidas', () => {
    const p = tokenizar('a partir de las 6');
    expect(coincide(p, 0, ['a', 'partir', 'de'])).toBe(true);
    marcar(p, 1, 2);
    expect(coincide(p, 0, ['a', 'partir', 'de'])).toBe(false);
  });

  it('primeraCoincidencia devuelve la primera frase que coincide', () => {
    const p = tokenizar('primera clase');
    expect(
      primeraCoincidencia(p, 0, [['primera', 'clase'], ['primera']]),
    ).toEqual(['primera', 'clase']);
    expect(primeraCoincidencia(p, 0, [['segunda']])).toBeUndefined();
  });
});

describe('enteroDe', () => {
  it.each([
    ['1239', 1239],
    ['0', 0],
    ['12a', undefined],
    ['1.5', undefined],
    ['1234567890', undefined],
    [undefined, undefined],
  ])('%j da %j', (entrada, esperado) => {
    expect(enteroDe(entrada)).toBe(esperado);
  });
});
