import type { Palabra } from './tokens';
import type { RutaLeida } from './ruta';

/** Palabras que nombran lo que se busca. */
export const PALABRAS_OBJETO: ReadonlySet<string> = new Set([
  'vuelo',
  'vuelos',
  'tiquete',
  'tiquetes',
  'boleto',
  'boletos',
  'pasaje',
  'pasajes',
  'itinerario',
  'itinerarios',
]);

/** Verbos y fórmulas con las que se pide una búsqueda. */
export const PALABRAS_ACCION: ReadonlySet<string> = new Set([
  'busco',
  'buscar',
  'necesito',
  'quiero',
  'ver',
  'mostrar',
  'muestrame',
  'hay',
  'tienen',
  'disponible',
  'disponibles',
  'cotizar',
  'mirar',
]);

/** Hay una palabra de objeto o de acción en el texto. */
export function hayPalabraDeBusqueda(palabras: readonly Palabra[]): boolean {
  return palabras.some(
    ({ texto }) => PALABRAS_OBJETO.has(texto) || PALABRAS_ACCION.has(texto),
  );
}

/**
 * Hay intención de buscar si aparece una palabra de objeto o de acción, o la
 * ruta trae un par o una ciudad con marcador, o hay un código con su palabra
 * clave. Una ciudad sola, sin marcador, no es intención.
 */
export function hayIntencion(
  palabras: readonly Palabra[],
  ruta: RutaLeida,
  codigoConPalabra: boolean,
): boolean {
  return hayPalabraDeBusqueda(palabras) || ruta.conMarcador || codigoConPalabra;
}
