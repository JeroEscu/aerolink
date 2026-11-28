import { ElementoMapa } from '../../../core/check-in/check-in.modelos';
import { siguienteSilla } from './navegacion-mapa';

const S = (etiqueta: string): ElementoMapa => ({ tipo: 'SILLA', etiqueta, estado: 'DISPONIBLE' });
const H: ElementoMapa = { tipo: 'HUECO' };
const P: ElementoMapa = { tipo: 'PASILLO' };

// Forma del nacional: la fila 1 solo A, la 28 sin E.
const filas = [
  { elementos: [S('1A'), H, H, P, H, H, H] },
  { elementos: [S('2A'), H, S('2C'), P, S('2D'), H, S('2F')] },
  { elementos: [S('3A'), S('3B'), S('3C'), P, S('3D'), S('3E'), S('3F')] },
  { elementos: [S('4A'), S('4B'), S('4C'), P, S('4D'), H, S('4F')] },
];

describe('siguienteSilla (teclado en el mapa)', () => {
  it('derecha e izquierda saltan huecos y pasillos', () => {
    expect(siguienteSilla(filas, { fila: 1, columna: 0 }, 'ArrowRight')).toEqual({
      fila: 1,
      columna: 2,
    });
    expect(siguienteSilla(filas, { fila: 1, columna: 2 }, 'ArrowRight')).toEqual({
      fila: 1,
      columna: 4,
    });
    expect(siguienteSilla(filas, { fila: 1, columna: 4 }, 'ArrowLeft')).toEqual({
      fila: 1,
      columna: 2,
    });
  });

  it('en los extremos de la fila se queda donde está', () => {
    expect(siguienteSilla(filas, { fila: 2, columna: 0 }, 'ArrowLeft')).toEqual({
      fila: 2,
      columna: 0,
    });
    expect(siguienteSilla(filas, { fila: 2, columna: 6 }, 'ArrowRight')).toEqual({
      fila: 2,
      columna: 6,
    });
  });

  it('arriba y abajo conservan la columna; si ahí hay un hueco, toman la silla más cercana', () => {
    expect(siguienteSilla(filas, { fila: 2, columna: 6 }, 'ArrowUp')).toEqual({
      fila: 1,
      columna: 6,
    });
    expect(siguienteSilla(filas, { fila: 2, columna: 5 }, 'ArrowDown')).toEqual({
      fila: 3,
      columna: 4,
    });
    expect(siguienteSilla(filas, { fila: 2, columna: 1 }, 'ArrowUp')).toEqual({
      fila: 1,
      columna: 0,
    });
  });

  it('salta filas sin sillas y no sale del mapa', () => {
    const conVacia = [{ elementos: [S('1A')] }, { elementos: [H] }, { elementos: [S('3A')] }];
    expect(siguienteSilla(conVacia, { fila: 0, columna: 0 }, 'ArrowDown')).toEqual({
      fila: 2,
      columna: 0,
    });
    expect(siguienteSilla(conVacia, { fila: 0, columna: 0 }, 'ArrowUp')).toEqual({
      fila: 0,
      columna: 0,
    });
    expect(siguienteSilla(conVacia, { fila: 2, columna: 0 }, 'ArrowDown')).toEqual({
      fila: 2,
      columna: 0,
    });
  });

  it('Inicio y Fin van a la primera y a la última silla de la fila', () => {
    expect(siguienteSilla(filas, { fila: 3, columna: 2 }, 'Home')).toEqual({ fila: 3, columna: 0 });
    expect(siguienteSilla(filas, { fila: 3, columna: 0 }, 'End')).toEqual({ fila: 3, columna: 6 });
    expect(siguienteSilla(filas, { fila: 1, columna: 2 }, 'End')).toEqual({ fila: 1, columna: 6 });
  });
});
