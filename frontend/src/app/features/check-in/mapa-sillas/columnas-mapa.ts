/** Cómo se reparte una fila del plano: nacional, primera internacional o económica internacional. */
export type FilaMapa = 'NACIONAL' | 'PRIMERA_INTERNACIONAL' | 'ECONOMICA_INTERNACIONAL';

/** Elementos de una fila de primera clase internacional: A, pasillo, D, G, pasillo, K. */
const ELEMENTOS_PRIMERA_INTERNACIONAL = 6;

/** El tipo de fila a partir del tipo de vuelo y de cuántos elementos trae (la primera clase trae seis). */
export function tipoDeFila(internacional: boolean, totalElementos: number): FilaMapa {
  if (!internacional) {
    return 'NACIONAL';
  }
  return totalElementos === ELEMENTOS_PRIMERA_INTERNACIONAL
    ? 'PRIMERA_INTERNACIONAL'
    : 'ECONOMICA_INTERNACIONAL';
}

/**
 * El `grid-column` de un elemento del plano. La columna 1 es el número de fila.
 *
 * - Nacional: una columna por elemento (sillas y pasillo), desde la 2.
 * - Internacional: cada silla de económica ocupa dos medias columnas y cada pasillo una; así, las
 *   sillas de primera clase caen sobre las de económica: A sobre B, K sobre J, D sobre la segunda
 *   media de D y la primera de E, y G sobre la segunda de E y la primera de G.
 *
 * Solo es presentación: el orden de los elementos y de los botones no cambia.
 */
export function columnasMapa(tipo: FilaMapa, indice: number): string {
  switch (tipo) {
    case 'NACIONAL':
      return `${indice + 2} / span 1`;
    case 'PRIMERA_INTERNACIONAL':
      return COLUMNAS_PRIMERA[indice] ?? 'auto';
    default:
      return columnaEconomica(indice);
  }
}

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
