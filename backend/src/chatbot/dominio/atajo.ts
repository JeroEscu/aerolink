import { normalizarTexto } from './normalizar';

export interface CiudadChatbot {
  id: string;
  nombre: string;
}

/** La ciudad cuyo nombre normalizado es exactamente el texto, si hay una. */
export function ciudadPorNombre(
  texto: string,
  ciudades: readonly CiudadChatbot[],
): CiudadChatbot | undefined {
  const t = normalizarTexto(texto);
  return t ? ciudades.find((c) => normalizarTexto(c.nombre) === t) : undefined;
}
