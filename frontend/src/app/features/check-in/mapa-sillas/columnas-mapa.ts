/**
 * Cómo se reparte una fila del plano: nacional, primera clase nacional (sin silla B ni E),
 * primera internacional o económica internacional.
 */
export type FilaMapa =
  'NACIONAL' | 'PRIMERA_NACIONAL' | 'PRIMERA_INTERNACIONAL' | 'ECONOMICA_INTERNACIONAL';

/** Elementos de una fila de primera clase internacional: A, pasillo, D, G, pasillo, K. */
const ELEMENTOS_PRIMERA_INTERNACIONAL = 6;

/**
 * El tipo de fila a partir del tipo de vuelo y de sus elementos. En el internacional, la primera
 * clase trae seis. En el nacional, la primera clase es la fila cuyo segundo elemento (B) es un hueco.
 */
export function tipoDeFila(
  internacional: boolean,
  elementos: readonly { tipo: string }[],
): FilaMapa {
  if (!internacional) {
    return elementos[1]?.tipo === 'HUECO' ? 'PRIMERA_NACIONAL' : 'NACIONAL';
  }
  return elementos.length === ELEMENTOS_PRIMERA_INTERNACIONAL
    ? 'PRIMERA_INTERNACIONAL'
    : 'ECONOMICA_INTERNACIONAL';
}

/**
 * El `grid-column` de un elemento del plano. La columna 1 es el número de fila.
 *
 * - Nacional: como el internacional, cada silla ocupa dos medias columnas y el pasillo una. En
 *   primera clase, las parejas A-C y D-F quedan centradas sobre A-B-C y D-E-F, y los huecos (sin
 *   columna) se ocultan para no crear filas implícitas.
 * - Internacional: cada silla de económica ocupa dos medias columnas y cada pasillo una; así, las
 *   sillas de primera clase caen sobre las de económica: A sobre B, K sobre J, D sobre la segunda
 *   media de D y la primera de E, y G sobre la segunda de E y la primera de G.
 *
 * Solo es presentación: el orden de los elementos y de los botones no cambia.
 */
export function columnasMapa(tipo: FilaMapa, indice: number, esHueco = false): string | null {
  switch (tipo) {
    case 'NACIONAL':
      return columnaNacional(indice);
    case 'PRIMERA_NACIONAL':
      return esHueco ? null : (COLUMNAS_PRIMERA_NACIONAL[indice] ?? 'auto');
    case 'PRIMERA_INTERNACIONAL':
      return COLUMNAS_PRIMERA[indice] ?? 'auto';
    default:
      return columnaEconomica(indice);
  }
}

/** A B C | D E F: tres sillas de dos medias columnas, un pasillo en la 8 y tres sillas. */
function columnaNacional(indice: number): string {
  if (indice < 3) {
    return `${2 + 2 * indice} / span 2`;
  }
  if (indice === 3) {
    return '8 / span 1';
  }
  return `${9 + 2 * (indice - 4)} / span 2`;
}

/** A sobre las medias 3 y 4, C sobre la 5 y la 6, D sobre la 10 y la 11, F sobre la 12 y la 13. */
const COLUMNAS_PRIMERA_NACIONAL = [
  '3 / span 2',
  '4 / span 2',
  '5 / span 2',
  '8 / span 1',
  '10 / span 2',
  '11 / span 2',
  '12 / span 2',
];

const COLUMNAS_PRIMERA = [
  '4 / span 2',
  '6 / span 4',
  '10 / span 2',
  '12 / span 2',
  '14 / span 4',
  '18 / span 2',
];

/** A B C | D E G | H J K: tres sillas de dos medias columnas, un pasillo, tres sillas, un pasillo, tres sillas. */
function columnaEconomica(indice: number): string {
  if (indice < 3) {
    return `${2 + 2 * indice} / span 2`;
  }
  if (indice === 3) {
    return '8 / span 1';
  }
  if (indice < 7) {
    return `${9 + 2 * (indice - 4)} / span 2`;
  }
  if (indice === 7) {
    return '15 / span 1';
  }
  return `${16 + 2 * (indice - 8)} / span 2`;
}
