/**
 * Página a la que hay que ir cuando la pedida no existe: la última si hay resultados y la 1 si no
 * hay ninguno. Devuelve `null` si la página existe o es la 1 (no hay nada que corregir).
 */
export function paginaCorregida(pagina: number, total: number, tamano: number): number | null {
  if (pagina <= 1) {
    return null;
  }
  const ultima = total > 0 && tamano > 0 ? Math.ceil(total / tamano) : 1;
  return pagina > ultima ? ultima : null;
}
