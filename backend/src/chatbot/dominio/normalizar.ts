const MARCA_DECIMAL = '';
const MARCA_HORA = '';

/**
 * Texto comparable (CB1): minúsculas, sin tildes (NFD, así «ñ» pasa a «n»),
 * «check-in» como «check in» y espacios colapsados. Antes de quitar los
 * signos `¿?¡!.,;:"«»()` conserva lo que importa para leer una búsqueda:
 * quita los puntos de miles («1.600.000» queda «1600000»), deja el decimal
 * que va delante de «millón» o «millones» («1,5 millones» queda «1.5
 * millones», y en un intervalo con unidad compartida, «entre 1,5 y 2
 * millones») y deja los dos puntos de una hora («3:30»). Es idempotente. Se
 * usa para interpretar el texto y para comparar nombres de ciudad.
 */
export function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/check-in/g, 'check in')
    .replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1')
    .replace(
      /(\d+)[.,](\d+)(?=\s*(?:millon|millones)(?![a-z])|\s+(?:y|a)\s+\d+(?:[.,]\d+)?\s*(?:millon|millones)(?![a-z]))/g,
      `$1${MARCA_DECIMAL}$2`,
    )
    .replace(/(\d):(?=\d{2}(?!\d))/g, `$1${MARCA_HORA}`)
    .replace(/[¿?¡!.,;:"«»()]/g, ' ')
    .replaceAll(MARCA_DECIMAL, '.')
    .replaceAll(MARCA_HORA, ':')
    .replace(/\s+/g, ' ')
    .trim();
}
