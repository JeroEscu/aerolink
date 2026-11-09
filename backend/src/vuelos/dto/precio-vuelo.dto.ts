/** Precio vigente de un vuelo (`Vuelo.obtenerPrecio`): porcentaje aplicado y precios finales en pesos enteros. */
export class PrecioVueloDto {
  /** La mayor promoción activa vigente; `null` si no hay (P1, P2). */
  porcentaje: number | null;
  ECONOMICA: number;
  PRIMERA: number;
}
