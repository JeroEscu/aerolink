import { TipoUsuario } from '../modelos/usuario';
import {
  RUTA_BUSCAR_VUELOS,
  RUTA_INICIO,
  RUTA_NOTICIAS,
  RUTA_RECOMENDACIONES,
  RUTA_VUELOS_ADMIN,
} from '../rutas';

/** Enlace de volver de la ficha: texto visible y URL interna (con sus parámetros). */
export interface DestinoVolver {
  texto: string;
  url: string;
}

/** Caminos desde los que se puede abrir la ficha (lista blanca; nada de URL externas). */
const ORIGENES: Record<string, string> = {
  [RUTA_INICIO]: 'Volver al inicio',
  [RUTA_NOTICIAS]: 'Volver a noticias',
  [RUTA_RECOMENDACIONES]: 'Volver a recomendaciones',
  [RUTA_BUSCAR_VUELOS]: 'Volver a la búsqueda',
  [RUTA_VUELOS_ADMIN]: 'Volver a la lista de vuelos',
};

const BASE = 'http://aerolink.invalid';

/**
 * Destino del enlace de volver de la ficha (U14). `volverA` es la URL de la pantalla desde la que
 * se abrió (viene en el estado de la navegación); solo se acepta una URL interna cuyo camino esté
 * en la lista blanca. Sin origen válido (correo, URL pegada, marcador): la lista de vuelos si la
 * sesión es de ADMINISTRADOR, y el inicio en los demás casos.
 */
export function destinoVolver(volverA: unknown, rol: TipoUsuario | null): DestinoVolver {
  if (typeof volverA === 'string' && volverA.startsWith('/')) {
    try {
      const url = new URL(volverA, BASE);
      const texto = url.origin === BASE ? ORIGENES[url.pathname] : undefined;
      if (texto !== undefined) {
        return { texto, url: `${url.pathname}${url.search}` };
      }
    } catch {
      // URL mal formada: se usa el destino por defecto.
    }
  }
  return rol === 'ADMINISTRADOR'
    ? { texto: ORIGENES[RUTA_VUELOS_ADMIN], url: RUTA_VUELOS_ADMIN }
    : { texto: ORIGENES[RUTA_INICIO], url: RUTA_INICIO };
}
