import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import {
  MINUTOS_DESPEGUE_ATERRIZAJE,
  RADIO_TIERRA_KM,
  REDONDEO_DURACION_MINUTOS,
  VELOCIDAD_KMH,
} from '../constantes-vuelos';

/** Datos de una ciudad que necesitan las funciones de ruta. */
export interface PuntoRuta {
  codigoPais: string;
  latitud: number;
  longitud: number;
  habilitadaInternacional: boolean;
}

const CODIGO_PAIS_LOCAL = 'CO';

/** Mensaje en español de la ruta que V1 no permite (lo usa el error de la feature 007). */
export const MENSAJE_RUTA_INVALIDA =
  'La ruta no es válida: debe unir dos ciudades distintas, ya sea dos de Colombia o una de Colombia y una extranjera, y en el segundo caso las dos deben estar habilitadas para vuelos internacionales.';

const aRadianes = (grados: number): number => (grados * Math.PI) / 180;

/** Distancia en kilómetros sobre la esfera terrestre (fórmula de Haversine, M3). */
export function distanciaKm(a: PuntoRuta, b: PuntoRuta): number {
  const dLat = aRadianes(b.latitud - a.latitud);
  const dLon = aRadianes(b.longitud - a.longitud);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aRadianes(a.latitud)) *
      Math.cos(aRadianes(b.latitud)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * RADIO_TIERRA_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Duración en minutos: distancia a la velocidad de crucero más los minutos
 * fijos de despegue y aterrizaje, redondeada hacia arriba a múltiplos de 5 (M3).
 */
export function calcularDuracionMinutos(a: PuntoRuta, b: PuntoRuta): number {
  const minutos =
    (distanciaKm(a, b) / VELOCIDAD_KMH) * 60 + MINUTOS_DESPEGUE_ATERRIZAJE;
  return (
    Math.ceil(minutos / REDONDEO_DURACION_MINUTOS) * REDONDEO_DURACION_MINUTOS
  );
}

/** Llegada = salida + duración, calculada en UTC (M2). */
export function calcularLlegada(salida: Date, minutos: number): Date {
  return new Date(salida.getTime() + minutos * 60_000);
}

/**
 * Tipo de vuelo según las ciudades (V1): NACIONAL si las dos son de Colombia y
 * distintas; INTERNACIONAL si exactamente una es de Colombia y ambas están
 * habilitadas; `null` si la ruta no es válida. Dos ciudades son la misma si
 * tienen las mismas coordenadas (cada ciudad del catálogo tiene las suyas).
 */
export function deducirTipoVuelo(a: PuntoRuta, b: PuntoRuta): TipoVuelo | null {
  if (a.latitud === b.latitud && a.longitud === b.longitud) {
    return null;
  }
  const locales =
    Number(a.codigoPais === CODIGO_PAIS_LOCAL) +
    Number(b.codigoPais === CODIGO_PAIS_LOCAL);
  if (locales === 2) {
    return TipoVuelo.NACIONAL;
  }
  if (locales === 1 && a.habilitadaInternacional && b.habilitadaInternacional) {
    return TipoVuelo.INTERNACIONAL;
  }
  return null;
}
