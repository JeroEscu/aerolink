/**
 * Destino al que vuelven «Registrar tarjeta» y «Recargar» cuando se abrieron desde el pago
 * (`?volver=`, plan 018 §8.7). Solo se acepta una ruta interna que empiece por `/pago`: nunca una URL
 * de otro sitio (sin redirecciones abiertas). Cualquier otra cosa da `null` y se vuelve a `/billetera`.
 */
export function destinoVueltaPago(valor: string | null | undefined): string | null {
  if (typeof valor !== 'string' || valor.length > 2000) {
    return null;
  }
  // Una ruta de pago: `/pago`, `/pago?…`, `/pago/…` o `/pago#…`.
  if (!/^\/pago(?:[/?#]|$)/.test(valor)) {
    return null;
  }
  // Sin `//` (URL relativa al protocolo), `\`, `..` ni caracteres de control.
  const conControl = Array.from(valor).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
  if (/\/\/|\\|\.\./.test(valor) || conControl) {
    return null;
  }
  return valor;
}
