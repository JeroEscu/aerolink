import { ClaseFicha, ClaseVuelo, HoraVuelo, TipoVuelo } from './vuelo';

/** Un resultado de `GET /api/vuelos` (plan de la 010, §5). Nunca viene agotado. */
export interface ResultadoBusqueda {
  codigo: number;
  tipo: TipoVuelo;
  origen: string;
  destino: string;
  /** En la hora y zona del origen */
  salida: HoraVuelo;
  /** En la hora y zona del destino */
  llegada: HoraVuelo;
  duracionMinutos: number;
  imagenUrl: string;
  /** Porcentaje de la mayor promoción vigente, o null */
  promocion: number | null;
  clases: { ECONOMICA: ClaseFicha; PRIMERA: ClaseFicha };
}

/** Respuesta 200 de `GET /api/vuelos`. */
export interface PaginaBusqueda {
  elementos: ResultadoBusqueda[];
  total: number;
  pagina: number;
  tamano: number;
}

/** Orden de los resultados (Clarificación 4). */
export type OrdenBusqueda = 'SALIDA' | 'PRECIO_ASC' | 'PRECIO_DESC';

/**
 * Criterios de la búsqueda. Texto vacío y `null` significan «sin criterio». Los mismos nombres
 * viajan en la URL del navegador y en `GET /api/vuelos`.
 */
export interface CriteriosBusqueda {
  /** Id de ciudad */
  origen: string;
  destino: string;
  /** AAAA-MM-DD, día en la hora del origen */
  fechaDesde: string;
  fechaHasta: string;
  /** HH:mm, hora de salida en la zona del origen */
  horaDesde: string;
  horaHasta: string;
  /** Pesos enteros */
  precioMaximo: number | null;
  clase: ClaseVuelo | null;
  tipo: TipoVuelo | null;
  /** Horas enteras */
  duracionMaxima: number | null;
  /** De 1 a 5; siempre filtra por cupos */
  pasajeros: number;
  codigo: number | null;
}

export const MAX_PASAJEROS_BUSQUEDA = 5;

/** Como al abrir la pantalla: sin criterios y con 1 pasajero. */
export const CRITERIOS_VACIOS: CriteriosBusqueda = {
  origen: '',
  destino: '',
  fechaDesde: '',
  fechaHasta: '',
  horaDesde: '',
  horaHasta: '',
  precioMaximo: null,
  clase: null,
  tipo: null,
  duracionMaxima: null,
  pasajeros: 1,
  codigo: null,
};

/** Tipo de viaje del buscador del inicio (U12). En la API solo existe `IDA_Y_VUELTA`. */
export type TipoViaje = 'SOLO_IDA' | 'IDA_Y_VUELTA';

/** Pasos de la búsqueda de ida y vuelta en `/vuelos` (feature 013). */
export type PasoIdaYVuelta = 'IDA' | 'REGRESO' | 'RESUMEN';

/**
 * Lo que `/vuelos?viaje=IDA_Y_VUELTA` guarda en la URL (plan de la 013, §4). Los filtros, la ruta y
 * los pasajeros van en `criterios` (sin fechas ni código: las fechas son `fechaIda` y
 * `fechaRegreso`). `ida` y `vuelta` son los códigos de los vuelos elegidos.
 */
export interface EstadoIdaYVuelta {
  criterios: CriteriosBusqueda;
  /** AAAA-MM-DD; vacío si falta o no es válida */
  fechaIda: string;
  fechaRegreso: string;
  orden: OrdenBusqueda;
  pagina: number;
  ida: number | null;
  vuelta: number | null;
}

/** Las cinco cajas de «Filtrar por» más el código, tal como se aplican juntas. */
export interface FiltrosAplicados {
  horaDesde: string;
  horaHasta: string;
  precioMaximo: number | null;
  clase: ClaseVuelo | null;
  tipo: TipoVuelo | null;
  duracionMaxima: number | null;
  codigo: number | null;
}
