import type { Clase } from '../../../common/enums/clase.enum';
import type { TipoVuelo } from '../../../common/enums/tipo-vuelo.enum';
import type { CiudadChatbot } from '../atajo';
import { normalizarTexto } from '../normalizar';
import { leerFechas, type FechasLeidas } from './fechas';
import {
  leerBarato,
  leerClase,
  leerCodigo,
  leerDuracion,
  leerIdaYVuelta,
  leerTipo,
} from './filtros';
import { leerHoras } from './horas';
import { hayIntencion } from './intencion';
import { leerPrecio } from './precio';
import { leerRuta, type RutaLeida } from './ruta';
import { tokenizar } from './tokens';

/** Lo que el lector entendió de una frase de búsqueda. */
export interface Lectura {
  /** Hay palabra de objeto o de acción, un par o una ciudad con marcador, o un código con palabra clave. */
  intencion: boolean;
  /** Hay al menos un dato válido (o una fecha que no sirve, para decirlo). */
  datos: boolean;
  ruta: RutaLeida;
  /** Un día o un rango; o por qué la fecha no sirve. */
  fechas?: FechasLeidas;
  /** `HH:mm`, límites incluidos. */
  horaDesde?: string;
  horaHasta?: string;
  /** Pesos, límites incluidos. */
  precioMinimo?: number;
  precioMaximo?: number;
  duracionMaxima?: number;
  codigo?: number;
  clase?: Clase;
  tipo?: TipoVuelo;
  /** Ordenar por precio de menor a mayor. */
  barato: boolean;
  /** La frase pide «ida y vuelta»: se busca la ida. */
  idaYVuelta: boolean;
}

/** Se busca si hay intención y al menos un dato. Sin dato, el texto sigue a los temas. */
export function debeBuscar(lectura: Lectura): boolean {
  return lectura.intencion && lectura.datos;
}

/**
 * Lector de búsquedas en texto libre (por reglas, sin servicios
 * externos; puro, sin Nest ni base de datos). Cada extractor marca las
 * palabras que usa y los siguientes no las reutilizan; el orden fijo resuelve
 * los choques: ruta, hora, fecha, duración, precio, código, clase, tipo y orden.
 *
 * - Ruta antes que todo: «desde» y «de» ante una ciudad son ruta; «hasta Madrid»
 *   tras «desde Pereira» también.
 * - Hora antes que fecha: «a las 8 de la mañana» es una hora, no mañana.
 * - Fecha antes que precio: «12/12» y «del 12 al 15» no son montos.
 * - Un número es hora solo con marca, y precio solo con palabra y unidad o desde 1.000.
 */
export function leerBusqueda(
  texto: string,
  ciudades: readonly CiudadChatbot[],
  ahora: Date = new Date(),
): Lectura {
  const palabras = tokenizar(normalizarTexto(texto));

  const ruta = leerRuta(palabras, ciudades);
  const { horaDesde, horaHasta } = leerHoras(palabras);
  const fechas = leerFechas(palabras, ahora);
  const duracionMaxima = leerDuracion(palabras);
  const { precioMinimo, precioMaximo } = leerPrecio(palabras);
  const codigo = leerCodigo(palabras)?.codigo;
  const clase = leerClase(palabras);
  const tipo = leerTipo(palabras);
  const barato = leerBarato(palabras);
  const idaYVuelta = leerIdaYVuelta(palabras);

  const datos =
    Boolean(ruta.origen ?? ruta.destino) ||
    fechas !== undefined ||
    horaDesde !== undefined ||
    horaHasta !== undefined ||
    precioMinimo !== undefined ||
    precioMaximo !== undefined ||
    duracionMaxima !== undefined ||
    codigo !== undefined ||
    clase !== undefined ||
    tipo !== undefined ||
    barato;

  return {
    intencion: hayIntencion(palabras, ruta, codigo !== undefined),
    datos,
    ruta,
    fechas,
    horaDesde,
    horaHasta,
    precioMinimo,
    precioMaximo,
    duracionMaxima,
    codigo,
    clase,
    tipo,
    barato,
    idaYVuelta,
  };
}
