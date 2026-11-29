import { CHATBOT_MAX_VUELOS } from '../constantes-chatbot';
import type { Bloque } from '../dto/respuesta-chatbot.dto';
import { parrafo } from './temas';

/** Textos de la búsqueda guiada (plan 025 §5.5). Los del usuario nunca se interpretan como marcas. */

/** `AAAA-MM-DD` → `dd/mm/aaaa`. */
export function formatoFecha(iso: string): string {
  const [anio, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${anio}`;
}

export const PREGUNTA_DESTINO = '¿A qué ciudad vas?';
export const PREGUNTA_FECHA =
  '¿Para qué fecha? Es opcional: si no eliges una, te muestro los próximos vuelos.';

export const preguntaDestino = (): Bloque => parrafo(PREGUNTA_DESTINO);
export const preguntaFecha = (): Bloque => parrafo(PREGUNTA_FECHA);

/** Texto plano sin interpretar marcas: lleva lo que escribió el usuario. */
export function textoPlano(texto: string): Bloque {
  return { tipo: 'PARRAFO', partes: [{ texto }] };
}

export function ciudadNoEncontrada(escrito: string): Bloque {
  return textoPlano(
    `No encontré la ciudad «${escrito}». Escríbela de nuevo o elige una de las sugerencias.`,
  );
}

function tramo(origen: string, destino: string, fecha?: string): string {
  return `de ${origen} a ${destino}${fecha ? ` el ${formatoFecha(fecha)}` : ''}`;
}

export function encabezadoResultados(
  origen: string,
  destino: string,
  fecha?: string,
): Bloque {
  return textoPlano(
    `Encontré estos vuelos ${tramo(origen, destino, fecha)} (hasta ${CHATBOT_MAX_VUELOS}):`,
  );
}

export function sinResultados(
  origen: string,
  destino: string,
  fecha?: string,
): Bloque {
  return textoPlano(
    `No encontré vuelos ${tramo(origen, destino, fecha)} por ahora. Prueba con otra fecha u otro destino, o mira las noticias para ver los nuevos vuelos.`,
  );
}
