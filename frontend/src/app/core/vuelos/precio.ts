/**
 * Espejo de presentación del cálculo del backend (`backend/src/vuelos/dominio/precio.ts`): solo
 * sirve para las vistas previas de crear y desactivar una promoción. Lo que se guarda y lo que
 * ve el cliente viene siempre del backend (D2). Aritmética entera, sin punto flotante (DAT-3):
 * `round(costo * (100 - porcentaje) / 100)` con el .5 hacia arriba (P3).
 * La prueba usa la misma tabla de casos que `backend/test/precio.e2e-spec.ts`.
 */
export function precioConPromocion(costo: number, porcentaje: number | null): number {
  const factor = 100 - (porcentaje ?? 0);
  return Math.floor((costo * factor + 50) / 100);
}
