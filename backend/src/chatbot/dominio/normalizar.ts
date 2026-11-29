/**
 * Texto comparable (CB1): minúsculas, sin tildes (NFD, así «ñ» pasa a «n»),
 * sin los signos `¿?¡!.,;:"«»()`, «check-in» como «check in» y espacios
 * colapsados. Es idempotente. Se usa para interpretar el texto y para
 * comparar nombres de ciudad.
 */
export function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/check-in/g, 'check in')
    .replace(/[¿?¡!.,;:"«»()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
