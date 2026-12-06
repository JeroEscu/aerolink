import { columnasMapa, tipoDeFila } from './columnas-mapa';

describe('columnasMapa', () => {
  const elementos = (tipos: string[]) => tipos.map((tipo) => ({ tipo }));
  const S = 'SILLA';
  const H = 'HUECO';
  const P = 'PASILLO';

  it('reconoce el tipo de fila por el tipo de vuelo y por sus elementos', () => {
    expect(tipoDeFila(false, elementos([S, S, S, P, S, S, S]))).toBe('NACIONAL');
    expect(tipoDeFila(false, elementos([S, H, S, P, S, H, S]))).toBe('PRIMERA_NACIONAL');
    expect(tipoDeFila(false, elementos([S, H, H, P, H, H, H]))).toBe('PRIMERA_NACIONAL');
    expect(tipoDeFila(false, elementos([S, S, S, P, S, H, S]))).toBe('NACIONAL');
    expect(tipoDeFila(true, elementos([S, P, S, S, P, S]))).toBe('PRIMERA_INTERNACIONAL');
    expect(tipoDeFila(true, elementos([S, S, S, P, S, S, S, P, S, S, S]))).toBe(
      'ECONOMICA_INTERNACIONAL',
    );
  });

  it('primera nacional, fila 1: A queda en el lugar de la fila 2 y los huecos se ocultan', () => {
    const fila1 = [S, H, H, P, H, H, H].map((t, i) => columnasMapa('PRIMERA_NACIONAL', i, t === H));
    expect(fila1).toEqual(['3 / span 2', null, null, '8 / span 1', null, null, null]);
  });

  it('primera nacional, fila 2: A, C, D y F en sus columnas y los huecos de B y E ocultos', () => {
    const fila2 = [S, H, S, P, S, H, S].map((t, i) => columnasMapa('PRIMERA_NACIONAL', i, t === H));
    expect(fila2).toEqual([
      '3 / span 2',
      null,
      '5 / span 2',
      '8 / span 1',
      '10 / span 2',
      null,
      '12 / span 2',
    ]);
  });

  it('primera nacional: las parejas A-C y D-F quedan centradas sobre B y E de la fila 8', () => {
    const inicio = (c: string | null) => Number(c!.split(' / ')[0]);
    const centro = (c: string | null) => inicio(c) + Number(c!.split('span ')[1]) / 2;
    const primera = (i: number) => columnasMapa('PRIMERA_NACIONAL', i);
    const normal = (i: number) => columnasMapa('NACIONAL', i);
    expect((centro(primera(0)) + centro(primera(2))) / 2).toBe(centro(normal(1)));
    expect((centro(primera(4)) + centro(primera(6))) / 2).toBe(centro(normal(5)));
  });

  it('nacional, fila 8: de la A a la F en su lugar y el pasillo en la 8', () => {
    const fila8 = [0, 1, 2, 3, 4, 5, 6].map((i) => columnasMapa('NACIONAL', i));
    expect(fila8).toEqual([
      '2 / span 2',
      '4 / span 2',
      '6 / span 2',
      '8 / span 1',
      '9 / span 2',
      '11 / span 2',
      '13 / span 2',
    ]);
  });

  it('nacional, fila 28: sin E, el resto en su lugar', () => {
    const fila28 = [S, S, S, P, S, H, S].map((t, i) => columnasMapa('NACIONAL', i, t === H));
    expect(fila28[4]).toBe('9 / span 2');
    expect(fila28[6]).toBe('13 / span 2');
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
    const inicio = (c: string | null) => Number(c!.split(' / ')[0]);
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
