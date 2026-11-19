import { ClaseVuelo } from '../modelos/vuelo';
import { claseInicial } from './clase-inicial';

const cupos = (economica: number, primera: number): Record<ClaseVuelo, number> => ({
  ECONOMICA: economica,
  PRIMERA: primera,
});

describe('claseInicial (misma tabla que el backend)', () => {
  it.each<[string, ClaseVuelo | null, Record<ClaseVuelo, number>, number, ClaseVuelo]>([
    ['sin filtro y la económica alcanza', null, cupos(10, 10), 3, 'ECONOMICA'],
    ['filtro PRIMERA y alcanza', 'PRIMERA', cupos(10, 10), 3, 'PRIMERA'],
    ['sin filtro y la económica no alcanza: la otra', null, cupos(1, 10), 3, 'PRIMERA'],
    ['filtro PRIMERA y no alcanza: la económica', 'PRIMERA', cupos(10, 2), 3, 'ECONOMICA'],
    ['cupos justos en la preferida', 'PRIMERA', cupos(0, 3), 3, 'PRIMERA'],
    ['ninguna alcanza: queda la preferida', null, cupos(1, 1), 3, 'ECONOMICA'],
  ])('%s', (_descripcion, filtro, c, pasajeros, esperado) => {
    expect(claseInicial(filtro, c, pasajeros)).toBe(esperado);
  });
});
