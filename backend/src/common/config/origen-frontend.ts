/**
 * Origen del frontend para CORS: la URL sin espacios ni barras finales, porque
 * el navegador envía el origen sin barra y la comparación es exacta.
 */
export function origenFrontend(url: string | undefined): string {
  return (url ?? '').trim().replace(/\/+$/, '');
}
