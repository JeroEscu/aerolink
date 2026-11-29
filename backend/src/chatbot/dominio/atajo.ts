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

const PREFIJOS = [
  'busco vuelos',
  'quiero viajar',
  'quiero ir',
  'vuelos',
  'vuelo',
];
const SEPARADORES = ['a', 'hacia', 'para'];
const FECHA_FINAL =
  /^(.+?)\s+(?:(?:para\s+)?el\s+|para\s+)?(\d{1,2}[/-]\d{1,2}[/-]\d{4}|hoy|manana)$/;

/**
 * Atajo de la búsqueda (8.1, plan §5.5): «[vuelos] de/desde X a/hacia/para Y
 * [el] [fecha]». Prueba cada aparición de «a», «hacia» o «para» como
 * separador y acepta la primera división donde los dos lados son ciudades;
 * así sirven los nombres de varias palabras. Con solo una ciudad no es atajo
 * (devuelve `null`).
 */
export function leerAtajo(
  texto: string,
  ciudades: readonly CiudadChatbot[],
  ahora: Date = new Date(),
): Atajo | null {
  let t = normalizarTexto(texto);
  const prefijo = PREFIJOS.find((p) => t.startsWith(`${p} `));
  if (prefijo) {
    t = t.slice(prefijo.length).trim();
  }
  const m = /^(?:de|desde)\s+(.+)$/.exec(t);
  if (!m) {
    return null;
  }
  const resto = m[1];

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
