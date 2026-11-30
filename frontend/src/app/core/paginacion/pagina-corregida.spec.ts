import { paginaCorregida } from './pagina-corregida';

describe('paginaCorregida', () => {
  it.each([
    ['la página existe', 2, 26, 10, null],
    ['la última página existe', 3, 26, 10, null],
    ['la página 1 nunca se corrige', 1, 26, 10, null],
    ['la página 1 sin resultados', 1, 0, 10, null],
    ['99 con 26 resultados y 10 por página', 99, 26, 10, 3],
    ['una más que la última', 4, 26, 10, 3],
    ['lista vacía con la página 5', 5, 0, 10, 1],
    ['total múltiplo exacto: la última existe', 3, 30, 10, null],
    ['total múltiplo exacto: una más', 4, 30, 10, 3],
    ['un solo resultado', 2, 1, 10, 1],
  ])('%s', (_caso, pagina, total, tamano, esperado) => {
    expect(paginaCorregida(pagina, total, tamano)).toBe(esperado);
  });
});
