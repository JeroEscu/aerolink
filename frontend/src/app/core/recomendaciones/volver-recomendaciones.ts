import { RUTA_BUSCAR_VUELOS, RUTA_INICIO } from '../rutas';

const BASE = 'http://aerolink.invalid';

/** Caminos desde los que se abre «Recomendaciones» (lista blanca; nada de URL externas). */
const ORIGENES: string[] = [RUTA_INICIO, RUTA_BUSCAR_VUELOS];

/**
 * Destino del enlace «Volver» de las recomendaciones. `volverA` es la URL de la pantalla desde la
 * que se abrieron (viene en el estado de la navegación); solo se acepta una URL interna cuyo
 * camino sea el inicio o la búsqueda de vuelos, con sus parámetros. Cualquier otro valor lleva
 * al inicio.
 */
export function destinoVolverRecomendaciones(volverA: unknown): string {
  if (typeof volverA === 'string' && volverA.startsWith('/')) {
    try {
      const url = new URL(volverA, BASE);
      if (url.origin === BASE && ORIGENES.includes(url.pathname)) {
        return `${url.pathname}${url.search}`;
      }
    } catch {
      // URL mal formada: se usa el inicio.
    }
  }
  return RUTA_INICIO;
}
