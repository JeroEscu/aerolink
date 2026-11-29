import { leerFecha } from './fecha-chatbot';
import { normalizarTexto } from './normalizar';

export interface CiudadChatbot {
  id: string;
  nombre: string;
}

export interface Atajo {
  origen: CiudadChatbot;
  destino: CiudadChatbot;
  /** `AAAA-MM-DD`, si la frase trae una fecha válida. */
  fecha?: string;
  /** Mensaje de la fecha que la frase trae pero no sirve (inválida, pasada o lejana). */
  errorFecha?: string;
}

/** La ciudad cuyo nombre normalizado es exactamente el texto, si hay una. */
export function ciudadPorNombre(
  texto: string,
  ciudades: readonly CiudadChatbot[],
): CiudadChatbot | undefined {
  const t = normalizarTexto(texto);
  return t ? ciudades.find((c) => normalizarTexto(c.nombre) === t) : undefined;
}

const SEPARADORES = ['a', 'hacia', 'para'];
const FECHA_FINAL =
  /^(.+?)\s+(?:(?:para\s+)?el\s+|para\s+)?(\d{1,2}[/-]\d{1,2}[/-]\d{4}|hoy|manana)$/;

/**
 * Atajo de la búsqueda (8.1, plan §5.5): «de/desde X a/hacia/para Y [el]
 * [fecha]» en cualquier parte de la frase; lo que haya antes de «de» se
 * ignora. Prueba cada aparición de «de» o «desde» como comienzo y, dentro de
 * ella, cada aparición de «a», «hacia» o «para» como separador; acepta la
 * primera división donde los dos lados son ciudades y después del destino solo
 * queda, si acaso, la fecha. Así sirven los nombres de varias palabras, incluso
 * los que contienen «de». Con solo una ciudad no es atajo (devuelve `null`).
 */
export function leerAtajo(
  texto: string,
  ciudades: readonly CiudadChatbot[],
  ahora: Date = new Date(),
): Atajo | null {
  const t = normalizarTexto(texto);
  for (const comienzo of t.matchAll(/(?<=^|\s)(?:desde|de)\s+/g)) {
    const resto = t.slice(comienzo.index + comienzo[0].length);
    const atajo = leerDesde(resto, ciudades, ahora);
    if (atajo) {
      return atajo;
    }
  }
  return null;
}

/** «X a Y [fecha]», con `resto` ya sin el «de» inicial. */
function leerDesde(
  resto: string,
  ciudades: readonly CiudadChatbot[],
  ahora: Date,
): Atajo | null {
  const cortes: { posicion: number; largo: number }[] = [];
  for (const separador of SEPARADORES) {
    const buscado = ` ${separador} `;
    for (
      let i = resto.indexOf(buscado);
      i !== -1;
      i = resto.indexOf(buscado, i + 1)
    ) {
      cortes.push({ posicion: i, largo: buscado.length });
    }
  }
  cortes.sort((a, b) => a.posicion - b.posicion);

  for (const { posicion, largo } of cortes) {
    const origen = ciudadPorNombre(resto.slice(0, posicion), ciudades);
    if (!origen) {
      continue;
    }
    const derecha = resto.slice(posicion + largo);
    const soloDestino = ciudadPorNombre(derecha, ciudades);
    if (soloDestino) {
      return { origen, destino: soloDestino };
    }
    const conFecha = FECHA_FINAL.exec(derecha);
    const destino = conFecha && ciudadPorNombre(conFecha[1], ciudades);
    if (conFecha && destino) {
      const leida = leerFecha(conFecha[2], ahora);
      return 'fecha' in leida
        ? { origen, destino, fecha: leida.fecha }
        : { origen, destino, errorFecha: leida.error };
    }
  }
  return null;
}
