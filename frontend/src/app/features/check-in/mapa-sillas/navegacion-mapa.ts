import { ElementoMapa } from '../../../core/check-in/check-in.modelos';

export interface PosicionSilla {
  fila: number;
  columna: number;
}

export type TeclaMapa = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';

export const TECLAS_MAPA: readonly string[] = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
];

type Filas = readonly { elementos: readonly ElementoMapa[] }[];

const esSilla = (f: Filas, p: PosicionSilla): boolean =>
  f[p.fila]?.elementos[p.columna]?.tipo === 'SILLA';

/** La silla de la fila más cercana a una columna (los huecos y pasillos no se enfocan). */
function sillaCercana(f: Filas, fila: number, columna: number): PosicionSilla | null {
  const elementos = f[fila]?.elementos ?? [];
  let mejor: PosicionSilla | null = null;
  elementos.forEach((e, c) => {
    if (
      e.tipo === 'SILLA' &&
      (mejor === null || Math.abs(c - columna) < Math.abs(mejor.columna - columna))
    ) {
      mejor = { fila, columna: c };
    }
  });
  return mejor;
}

/**
 * A qué silla pasa el foco con una flecha, Inicio o Fin: izquierda y derecha saltan los huecos y
 * pasillos de la fila; arriba y abajo buscan en la fila vecina la silla más cercana a la misma
 * columna. Si no hay a dónde ir, se queda donde estaba.
 */
export function siguienteSilla(f: Filas, desde: PosicionSilla, tecla: TeclaMapa): PosicionSilla {
  const columnas = f[desde.fila]?.elementos.length ?? 0;
  switch (tecla) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      const paso = tecla === 'ArrowLeft' ? -1 : 1;
      for (let c = desde.columna + paso; c >= 0 && c < columnas; c += paso) {
        if (esSilla(f, { fila: desde.fila, columna: c })) {
          return { fila: desde.fila, columna: c };
        }
      }
      return desde;
    }
    case 'Home':
    case 'End': {
      const paso = tecla === 'Home' ? 1 : -1;
      for (let c = tecla === 'Home' ? 0 : columnas - 1; c >= 0 && c < columnas; c += paso) {
        if (esSilla(f, { fila: desde.fila, columna: c })) {
          return { fila: desde.fila, columna: c };
        }
      }
      return desde;
    }
    default: {
      const paso = tecla === 'ArrowUp' ? -1 : 1;
      for (let fila = desde.fila + paso; fila >= 0 && fila < f.length; fila += paso) {
        const silla = sillaCercana(f, fila, desde.columna);
        if (silla) {
          return silla;
        }
      }
      return desde;
    }
  }
}
