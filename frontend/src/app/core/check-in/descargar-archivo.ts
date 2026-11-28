/** Nombre del PDF de un pasabordo (el backend no expone `Content-Disposition` por CORS). */
export function nombrePasabordo(codigoReserva: string, silla: string | null): string {
  return silla === null || silla === ''
    ? `pasabordo-${codigoReserva}.pdf`
    : `pasabordo-${codigoReserva}-${silla}.pdf`;
}

/** Entrega un `Blob` como descarga: enlace temporal que se revoca al terminar. */
export function descargarArchivo(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.style.display = 'none';
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  // Se revoca después del clic: algunos navegadores todavía leen la URL al iniciar la descarga.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
