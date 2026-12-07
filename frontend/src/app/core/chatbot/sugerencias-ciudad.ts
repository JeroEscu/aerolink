import { CUALQUIERA } from '../modelos/chatbot';

/** Texto sin tildes ni mayúsculas, con los espacios colapsados («ñ» pasa a «n»). */
export function normalizarCiudad(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export const MAX_SUGERENCIAS = 5;

/** Texto de la píldora fija; es también lo que se envía al elegirla. */
export const TEXTO_CUALQUIER_CIUDAD = 'Cualquier ciudad';

/**
 * Sugerencias de los pasos ORIGEN y DESTINO: «Cualquier ciudad» va siempre primera, también con el
 * campo vacío, y le siguen las ciudades que encajan con el texto.
 */
export function sugerenciasDePaso<T extends { id: string; nombre: string }>(
  texto: string,
  ciudades: readonly T[],
  excluirId?: string,
): { id: string; nombre: string }[] {
  return [
    { id: CUALQUIERA, nombre: TEXTO_CUALQUIER_CIUDAD },
    ...sugerirCiudades(texto, ciudades, excluirId),
  ];
}

/**
 * Hasta 5 ciudades cuyo nombre (sin tildes) empieza por el texto o tiene una palabra que empieza
 * por él. Las que empiezan por el texto van primero. `excluirId` quita la ciudad de origen en el
 * paso DESTINO. Con el texto vacío no sugiere nada.
 */
export function sugerirCiudades<T extends { id: string; nombre: string }>(
  texto: string,
  ciudades: readonly T[],
  excluirId?: string,
): T[] {
  const buscado = normalizarCiudad(texto);
  if (buscado === '') {
    return [];
  }
  const alInicio: T[] = [];
  const porPalabra: T[] = [];
  for (const ciudad of ciudades) {
    if (ciudad.id === excluirId) {
      continue;
    }
    const nombre = normalizarCiudad(ciudad.nombre);
    if (nombre.startsWith(buscado)) {
      alInicio.push(ciudad);
    } else if (nombre.split(' ').some((palabra) => palabra.startsWith(buscado))) {
      porPalabra.push(ciudad);
    }
  }
  const porNombre = (a: T, b: T) => a.nombre.localeCompare(b.nombre, 'es');
  return [...alInicio.sort(porNombre), ...porPalabra.sort(porNombre)].slice(0, MAX_SUGERENCIAS);
}
