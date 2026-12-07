import type { Bloque } from '../dto/respuesta-chatbot.dto';
import {
  describirFecha,
  describirFiltros,
  describirRuta,
  type ConsultaChatbot,
} from './consulta-chatbot';
import { parrafo } from './temas';

/** Textos de la búsqueda guiada y de los resultados. Los del usuario nunca se interpretan como marcas. */

export const PREGUNTA_DESTINO = '¿A qué ciudad vas?';
export const PREGUNTA_FECHA =
  '¿Para qué fecha? Es opcional: si no eliges una, te muestro los próximos vuelos.';
/** Con «Cualquier ciudad» en origen y en destino la fecha deja de ser opcional. */
export const PREGUNTA_FECHA_OBLIGATORIA =
  '¿Para qué fecha? Como no elegiste origen ni destino, necesito una.';
export const MENSAJE_FECHA_OBLIGATORIA =
  'Necesito una fecha porque no elegiste origen ni destino.';
export const AVISO_IDA_Y_VUELTA =
  'Te muestro los vuelos de ida; el regreso lo eliges en Buscar vuelos.';

export const preguntaDestino = (): Bloque => parrafo(PREGUNTA_DESTINO);
export const preguntaFecha = (obligatoria = false): Bloque =>
  parrafo(obligatoria ? PREGUNTA_FECHA_OBLIGATORIA : PREGUNTA_FECHA);

/** Texto plano sin interpretar marcas: lleva lo que escribió el usuario. */
export function textoPlano(texto: string): Bloque {
  return { tipo: 'PARRAFO', partes: [{ texto }] };
}

export function ciudadNoEncontrada(escrito: string): Bloque {
  return textoPlano(
    `No encontré la ciudad «${escrito}». Escríbela de nuevo o elige una de las sugerencias.`,
  );
}

/**
 * «Encontré estos vuelos de Pereira a Madrid el 12/12/2026:» y, si hay más
 * filtros, «Con: salida de 14:00 a 17:00 · hasta $500.000.». Con «ida y
 * vuelta», un párrafo que avisa que solo se muestra la ida.
 */
export function bloquesResultados(consulta: ConsultaChatbot): Bloque[] {
  const bloques = [
    textoPlano(
      `Encontré estos vuelos${describirRuta(consulta)}${describirFecha(consulta)}:`,
    ),
  ];
  const filtros = describirFiltros(consulta);
  if (filtros.length > 0) {
    bloques.push(textoPlano(`Con: ${filtros.join(' · ')}.`));
  }
  if (consulta.idaYVuelta) {
    bloques.push(textoPlano(AVISO_IDA_Y_VUELTA));
  }
  return bloques;
}

export function bloquesSinResultados(consulta: ConsultaChatbot): Bloque[] {
  const conFiltros = describirFiltros(consulta).length > 0;
  const bloques = [
    textoPlano(
      `No encontré vuelos${describirRuta(consulta)}${describirFecha(consulta)}${conFiltros ? ' con esos filtros' : ''} por ahora. Prueba con otra fecha u otro destino, o mira las noticias para ver los nuevos vuelos.`,
    ),
  ];
  if (consulta.idaYVuelta) {
    bloques.push(textoPlano(AVISO_IDA_Y_VUELTA));
  }
  return bloques;
}
