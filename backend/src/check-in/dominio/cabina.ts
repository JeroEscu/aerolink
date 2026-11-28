import { Clase } from '../../common/enums/clase.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import {
  CAPACIDAD,
  ULTIMA_SILLA_PRIMERA,
} from '../../vuelos/constantes-vuelos';

/**
 * Distribución de la cabina (SL5). Es la única tabla del sistema: el número de
 * silla (`silla.numero`, 1 a 150 o 250) recorre las filas de adelante hacia
 * atrás y cada fila de izquierda a derecha; la etiqueta («12C») sale de aquí.
 * El mapa llega al frontend ya armado por filas (plan §1).
 */

export type ElementoCabina =
  | { tipo: 'SILLA'; etiqueta: string; numero: number }
  | { tipo: 'HUECO' }
  | { tipo: 'PASILLO' };

export interface FilaCabina {
  fila: number;
  clase: Clase;
  elementos: ElementoCabina[];
}

/** Un bloque de filas con la misma disposición. `letras` = las sillas que existen en ese bloque. */
interface BloqueFilas {
  desde: number;
  hasta: number;
  /** Columnas de la disposición, con `|` por cada pasillo. */
  columnas: readonly string[];
  letras: string;
}

const NAC = ['A', 'B', 'C', '|', 'D', 'E', 'F'] as const;
const INT_PRIMERA = ['A', '|', 'D', 'G', '|', 'K'] as const;
const INT_ECONOMICA = [
  'A',
  'B',
  'C',
  '|',
  'D',
  'E',
  'G',
  '|',
  'H',
  'J',
  'K',
] as const;

const BLOQUES: Record<TipoVuelo, readonly BloqueFilas[]> = {
  // Un pasillo. Primera: 1 + 24 = 25. Económica: 120 + 5 = 125.
  [TipoVuelo.NACIONAL]: [
    { desde: 1, hasta: 1, columnas: NAC, letras: 'A' },
    { desde: 2, hasta: 7, columnas: NAC, letras: 'ACDF' },
    { desde: 8, hasta: 27, columnas: NAC, letras: 'ABCDEF' },
    { desde: 28, hasta: 28, columnas: NAC, letras: 'ABCDF' },
  ],
  // Dos pasillos. Primera: 48 + 2 = 50. Económica: 198 + 2 = 200.
  [TipoVuelo.INTERNACIONAL]: [
    { desde: 1, hasta: 12, columnas: INT_PRIMERA, letras: 'ADGK' },
    { desde: 13, hasta: 13, columnas: INT_PRIMERA, letras: 'AK' },
    { desde: 14, hasta: 35, columnas: INT_ECONOMICA, letras: 'ABCDEGHJK' },
    { desde: 36, hasta: 36, columnas: INT_ECONOMICA, letras: 'DG' },
  ],
};

interface Plano {
  filas: FilaCabina[];
  porNumero: Map<number, string>;
  porEtiqueta: Map<string, number>;
}

function construir(tipo: TipoVuelo): Plano {
  const filas: FilaCabina[] = [];
  const porNumero = new Map<number, string>();
  const porEtiqueta = new Map<string, number>();
  let numero = 0;
  for (const bloque of BLOQUES[tipo]) {
    for (let fila = bloque.desde; fila <= bloque.hasta; fila++) {
      const elementos: ElementoCabina[] = [];
      for (const columna of bloque.columnas) {
        if (columna === '|') {
          elementos.push({ tipo: 'PASILLO' });
        } else if (bloque.letras.includes(columna)) {
          numero += 1;
          const etiqueta = `${fila}${columna}`;
          porNumero.set(numero, etiqueta);
          porEtiqueta.set(etiqueta, numero);
          elementos.push({ tipo: 'SILLA', etiqueta, numero });
        } else {
          elementos.push({ tipo: 'HUECO' });
        }
      }
      filas.push({
        fila,
        clase:
          numero <= ULTIMA_SILLA_PRIMERA[tipo]
            ? Clase.PRIMERA
            : Clase.ECONOMICA,
        elementos,
      });
    }
  }
  if (numero !== CAPACIDAD[tipo]) {
    throw new Error(
      `La cabina ${tipo} tiene ${numero} sillas, no ${CAPACIDAD[tipo]}`,
    );
  }
  return { filas, porNumero, porEtiqueta };
}

const PLANOS: Record<TipoVuelo, Plano> = {
  [TipoVuelo.NACIONAL]: construir(TipoVuelo.NACIONAL),
  [TipoVuelo.INTERNACIONAL]: construir(TipoVuelo.INTERNACIONAL),
};

/** Etiqueta de fila y letra de una silla (`silla.numero` → «14C»). Lanza si el número no existe en ese tipo de vuelo. */
export function etiquetaSilla(tipo: TipoVuelo, numero: number): string {
  const etiqueta = PLANOS[tipo].porNumero.get(numero);
  if (etiqueta === undefined) {
    throw new RangeError(`La silla ${numero} no existe en un vuelo ${tipo}`);
  }
  return etiqueta;
}

/**
 * Número de silla de una etiqueta («14c» o «14C» → 66). Devuelve `null` si la
 * etiqueta no existe en ese tipo de vuelo (por ejemplo la 1B o la 14L).
 */
export function numeroDeEtiqueta(
  tipo: TipoVuelo,
  etiqueta: string,
): number | null {
  if (typeof etiqueta !== 'string') {
    return null;
  }
  return PLANOS[tipo].porEtiqueta.get(etiqueta.trim().toUpperCase()) ?? null;
}

/**
 * Filas de la cabina con sus sillas, huecos (espacio sin sillas, sin rótulo) y
 * pasillos. Cada fila trae la clase de sus sillas; las dos primeras clases no
 * comparten fila.
 */
export function filasCabina(tipo: TipoVuelo): readonly FilaCabina[] {
  return PLANOS[tipo].filas;
}
