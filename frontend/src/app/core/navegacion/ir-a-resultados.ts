/** Tiempo mínimo que se muestra la carga de una búsqueda, aunque la respuesta llegue antes. */
export const CARGA_MINIMA_BUSQUEDA_MS = 500;

/**
 * Espera a que termine la promesa y a que pasen `ms` milisegundos, lo que ocurra al final.
 * Devuelve lo mismo que la promesa (valor o error), pero solo después del mínimo, para que la
 * carga no parpadee.
 */
export async function esperarMinimo<T>(
  promesa: Promise<T>,
  ms: number = CARGA_MINIMA_BUSQUEDA_MS,
): Promise<T> {
  const espera = new Promise<void>((resolver) => setTimeout(resolver, ms));
  const [resultado] = await Promise.allSettled([promesa, espera]);
  if (resultado.status === 'rejected') {
    throw resultado.reason;
  }
  return resultado.value;
}

/** Con «reducir movimiento» activo en el sistema, el desplazamiento es inmediato. */
function reducirMovimiento(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Baja hasta los resultados de una búsqueda y deja el foco en su encabezado. El desplazamiento es
 * suave, salvo con `prefers-reduced-motion`; el foco no desplaza por su cuenta para no competir con
 * la animación.
 */
export function irAResultados(destino: HTMLElement, foco: HTMLElement): void {
  destino.scrollIntoView?.({ behavior: reducirMovimiento() ? 'auto' : 'smooth', block: 'start' });
  foco.focus({ preventScroll: true });
}
