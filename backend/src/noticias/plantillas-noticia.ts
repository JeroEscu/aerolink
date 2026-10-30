import { HoraVuelo } from '../vuelos/dominio/hora-vuelo';

/** Pesos con separador de miles a la colombiana, a partir de dígitos (DAT-3: sin decimales flotantes). */
export function formatearPesos(costo: string | number): string {
  const digitos = String(costo).split('.')[0];
  return `$ ${digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

/** Texto de la salida en la hora del origen con la zona visible (P5, M2). */
export function textoSalida(salida: HoraVuelo): string {
  return `Sale el ${salida.fecha} a las ${salida.hora} · ${salida.ciudad}, ${salida.zona}`;
}

/** Título de la noticia de un vuelo nuevo: la ruta (P5). */
export function tituloNoticiaVuelo(origen: string, destino: string): string {
  return `${origen} → ${destino}`;
}

/** Contenido de la noticia de un vuelo nuevo: salida con zona y «Desde $ X» (P5). */
export function contenidoNoticiaVuelo(
  salida: HoraVuelo,
  costoEconomica: string | number,
): string {
  return `${textoSalida(salida)}\nDesde ${formatearPesos(costoEconomica)}`;
}
