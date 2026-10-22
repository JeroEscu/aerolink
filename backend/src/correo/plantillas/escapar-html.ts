const REEMPLAZOS: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapa todo dato que se inserta en un correo HTML. */
export function escaparHtml(valor: string): string {
  return valor.replace(/[&<>"']/g, (c) => REEMPLAZOS[c]);
}
