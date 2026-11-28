import { TipoNoticia } from '../common/enums/tipo-noticia.enum';
import { HoraVuelo } from '../vuelos/dominio/hora-vuelo';

/** Pesos con separador de miles a la colombiana, a partir de dígitos (DAT-3: sin decimales flotantes). */
export function formatearPesos(costo: string | number): string {
  const digitos = String(costo).split('.')[0];
  return `$${digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

/** Texto de la salida en la hora del origen con la zona visible (P5, M2). */
export function textoSalida(salida: HoraVuelo): string {
  return `Sale el ${salida.fecha} a las ${salida.hora} · ${salida.ciudad}, ${salida.zona}`;
}

/** Título de la noticia de un vuelo nuevo: la ruta (P5). */
export function tituloNoticiaVuelo(origen: string, destino: string): string {
  return `${origen} → ${destino}`;
}

/** Contenido de la noticia de un vuelo nuevo: salida con zona y «Desde $X» (P5). */
export function contenidoNoticiaVuelo(
  salida: HoraVuelo,
  costoEconomica: string | number,
): string {
  return `${textoSalida(salida)}\nDesde ${formatearPesos(costoEconomica)}`;
}

/** Título de la noticia de una promoción: la ruta, como la del vuelo (P5). */
export function tituloNoticiaPromocion(
  origen: string,
  destino: string,
): string {
  return tituloNoticiaVuelo(origen, destino);
}

/**
 * Contenido de la noticia de una promoción (P5): el porcentaje, el vuelo y la
 * salida con zona. No lleva precio final.
 */
export function contenidoNoticiaPromocion(
  porcentaje: number,
  codigoVuelo: number,
  salida: HoraVuelo,
): string {
  return `${porcentaje} % de descuento en las dos clases\nVuelo ${codigoVuelo} · ${textoSalida(salida)}`;
}

/** Título de la noticia de cancelación por fuerza mayor (HU12-V8). */
export function tituloNoticiaCancelacion(codigoVuelo: number): string {
  return `Vuelo ${codigoVuelo} cancelado por fuerza mayor`;
}

/**
 * Contenido de la noticia de cancelación (P5): ruta, salida con zona (hora del
 * origen) y motivo. El motivo vive solo aquí (no hay columna propia).
 */
export function contenidoNoticiaCancelacion(
  origen: string,
  destino: string,
  salida: HoraVuelo,
  motivo: string,
): string {
  return `${origen} → ${destino}\n${textoSalida(salida)}\nMotivo: ${motivo}`;
}

const SEPARADOR_MOTIVO = '\nMotivo: ';

/**
 * Inversa de `contenidoNoticiaCancelacion`: el motivo que escribió el
 * administrador, lo que sigue a la primera aparición de «\nMotivo: ». Las dos
 * líneas anteriores son ciudades y una fecha, así que nunca lo contienen: un
 * motivo con saltos de línea o con «Motivo:» dentro se conserva entero. Si el
 * contenido no trae motivo, `null`.
 */
export function motivoDeContenidoCancelacion(contenido: string): string | null {
  const i = contenido.indexOf(SEPARADOR_MOTIVO);
  if (i < 0) {
    return null;
  }
  const motivo = contenido.slice(i + SEPARADOR_MOTIVO.length);
  return motivo.length > 0 ? motivo : null;
}

/**
 * Título que ve el público (HU25-V1, D1): se arma al leer, sin tocar el título
 * guardado. «Nuevo vuelo Origen → Destino», «Promoción Origen → Destino» o el
 * de la cancelación por fuerza mayor.
 */
export function tituloVisibleNoticia(
  tipo: TipoNoticia,
  origen: string,
  destino: string,
  codigoVuelo: number,
): string {
  switch (tipo) {
    case TipoNoticia.VUELO:
      return `Nuevo vuelo ${origen} → ${destino}`;
    case TipoNoticia.PROMOCION:
      return `Promoción ${origen} → ${destino}`;
    case TipoNoticia.CANCELACION:
      return tituloNoticiaCancelacion(codigoVuelo);
  }
}
