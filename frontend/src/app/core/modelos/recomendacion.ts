import { HoraVuelo, TipoVuelo } from './vuelo';

/** Estado de la página de recomendaciones (P6a). */
export type EstadoRecomendaciones = 'SIN_HISTORIAL' | 'SIN_VUELOS' | 'CON_VUELOS';

/** Clase del precio «desde»: económica o, si no tiene cupo, primera (D6). */
export type ClaseDesde = 'ECONOMICA' | 'PRIMERA';

/** Vuelo recomendado; el backend lo entrega ordenado y sin puntaje ni motivo (RV19). */
export interface VueloRecomendado {
  codigo: number;
  tipo: TipoVuelo;
  origen: string;
  destino: string;
  /** Salida en la hora del origen con su zona */
  salida: HoraVuelo;
  claseDesde: ClaseDesde;
  /** Costo base de la clase «desde» */
  costoDesde: number;
  /** Porcentaje de la mayor promoción vigente, o null */
  promocion: number | null;
  /** Precio final con la promoción (igual al costo si no hay) */
  precioDesde: number;
  imagenUrl: string;
}

/** Respuesta de `POST /api/recomendaciones/apertura` y `/actualizacion`. */
export interface Recomendaciones {
  estado: EstadoRecomendaciones;
  vuelos: VueloRecomendado[];
  /** Se guardó una recomendación nueva (P9) */
  nueva: boolean;
}

/** Respuesta de `POST /api/recomendaciones/seccion` (Buscar vuelos). */
export interface SeccionRecomendaciones {
  /** Había una recomendación sin ver antes de esta visita */
  aviso: boolean;
  vuelos: VueloRecomendado[];
}

/** Respuesta de `GET /api/recomendaciones/aviso`. */
export interface AvisoRecomendaciones {
  aviso: boolean;
}
