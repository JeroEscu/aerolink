import { RUTA_VUELOS_ADMIN, rutaFichaVuelo } from '../rutas';

/** Estado de navegación que recibe la pantalla de edición. */
export interface EstadoEdicion {
  volverA?: unknown;
  volverFicha?: unknown;
}

/** A dónde vuelve la edición: la ficha del vuelo (con su propio origen) o la lista de vuelos. */
export interface DestinoEdicion {
  /** true si se llegó desde la ficha de este vuelo */
  desdeFicha: boolean;
  url: string;
  /** Estado de la navegación de vuelta; solo la ficha lo necesita. */
  state: { volverA: unknown } | undefined;
}

/**
 * Destino de las salidas de la edición. Si se abrió desde la ficha de este mismo vuelo, vuelve a
 * ella y le pasa su origen para que su «Volver» siga llevando a donde estaba la persona. En
 * cualquier otro caso (lista, URL pegada, otro vuelo, estado ajeno) vuelve a la lista de vuelos.
 */
export function destinoEdicion(estado: unknown, codigo: number | string): DestinoEdicion {
  const datos = typeof estado === 'object' && estado !== null ? (estado as EstadoEdicion) : null;
  const ficha = rutaFichaVuelo(Number(codigo));
  if (datos !== null && datos.volverA === ficha) {
    return { desdeFicha: true, url: ficha, state: { volverA: datos.volverFicha } };
  }
  return { desdeFicha: false, url: RUTA_VUELOS_ADMIN, state: undefined };
}
