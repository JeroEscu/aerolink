/** Entero con puntos de miles (`1234567` → `1.234.567`), sin depender del ICU. */
export function formatoPesos(valor: number | string): string {
  return String(valor).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
