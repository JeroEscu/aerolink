import { columnasMapa, tipoDeFila } from './columnas-mapa';

describe('columnasMapa', () => {
  it('reconoce el tipo de fila por el tipo de vuelo y el número de elementos', () => {
    expect(tipoDeFila(false, 7)).toBe('NACIONAL');
    expect(tipoDeFila(true, 6)).toBe('PRIMERA_INTERNACIONAL');
    expect(tipoDeFila(true, 11)).toBe('ECONOMICA_INTERNACIONAL');
  });

  it.each([
    [0, '2 / span 1'],
    [2, '4 / span 1'],
    [3, '5 / span 1'],
    [4, '6 / span 1'],
    [6, '8 / span 1'],
  ])('nacional: el elemento %i va en su columna de siempre (%s)', (indice, esperado) => {
    expect(columnasMapa('NACIONAL', indice)).toBe(esperado);
  });

  it.each([
    [0, '2 / span 2'],
    [1, '4 / span 2'],
    [2, '6 / span 2'],
    [3, '8 / span 1'],
    [4, '9 / span 2'],
    [5, '11 / span 2'],
    [6, '13 / span 2'],
    [7, '15 / span 1'],
    [8, '16 / span 2'],
    [9, '18 / span 2'],
    [10, '20 / span 2'],
  ])('económica internacional: el elemento %i ocupa %s', (indice, esperado) => {
    expect(columnasMapa('ECONOMICA_INTERNACIONAL', indice)).toBe(esperado);
  });

  it('primera internacional: A sobre B, K sobre J, D sobre D y E, G sobre E y G', () => {
    const economica = (i: number) => columnasMapa('ECONOMICA_INTERNACIONAL', i);
    const primera = (i: number) => columnasMapa('PRIMERA_INTERNACIONAL', i);
    expect(primera(0)).toBe(economica(1));
    expect(primera(5)).toBe(economica(9));
    expect(primera(2)).toBe('10 / span 2');
    expect(primera(3)).toBe('12 / span 2');
  });

  it('primera internacional: D y G tocan las medias que dicen y no se pisan', () => {
    const inicio = (c: string) => Number(c.split(' / ')[0]);
    const D = columnasMapa('PRIMERA_INTERNACIONAL', 2);
    const G = columnasMapa('PRIMERA_INTERNACIONAL', 3);
    // La segunda media de D de económica es la columna 10 y la primera de E, la 11.
    expect(inicio(D)).toBe(inicio(columnasMapa('ECONOMICA_INTERNACIONAL', 4)) + 1);
    // La segunda media de E es la columna 12 y la primera de G, la 13.
    expect(inicio(G)).toBe(inicio(columnasMapa('ECONOMICA_INTERNACIONAL', 5)) + 1);
    expect(inicio(G)).toBe(inicio(D) + 2);
  });

  it('los pasillos de primera cubren el espacio entre sus sillas', () => {
    expect(columnasMapa('PRIMERA_INTERNACIONAL', 1)).toBe('6 / span 4');
    expect(columnasMapa('PRIMERA_INTERNACIONAL', 4)).toBe('14 / span 4');
  });
});
