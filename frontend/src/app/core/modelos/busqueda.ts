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
  precioMinimo: number | null;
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
  precioMinimo: null,
  precioMaximo: null,
  clase: null,
  tipo: null,
  duracionMaxima: null,
  pasajeros: 1,
  codigo: null,
};

/** Tipo de viaje del flujo 1 (U12, U15). Los dos llegan a la API como `tipoViaje`. */
export type TipoViaje = 'SOLO_IDA' | 'IDA_Y_VUELTA';

/**
 * Pasos del flujo 1 en `/vuelos?viaje=…`: la lista del día de ida, el regreso (solo ida y vuelta)
 * y el resumen del viaje.
 */
export type PasoModoViaje = 'LISTA' | 'REGRESO' | 'RESUMEN';

/**
 * Lo que `/vuelos?viaje=SOLO_IDA|IDA_Y_VUELTA` guarda en la URL (plan de la 014, §4.1). Los
 * filtros, la ruta y los pasajeros van en `criterios` (sin fechas, código ni tipo de vuelo: las
 * fechas son `fechaIda` y `fechaRegreso`). `ida` y `vuelta` son los códigos de los vuelos elegidos;
 * en solo ida `fechaRegreso` está vacío y `vuelta` es `null`.
 */
export interface EstadoModoViaje {
  tipoViaje: TipoViaje;
  criterios: CriteriosBusqueda;
  /** AAAA-MM-DD; vacío si falta o no es válida */
  fechaIda: string;
  fechaRegreso: string;
  orden: OrdenBusqueda;
  pagina: number;
  ida: number | null;
  vuelta: number | null;
  /**
   * Filtros del paso «Elige tu vuelo de regreso» (ida y vuelta): un juego propio con prefijo `r` en
   * la URL, copiado de los de la ida al elegirla. Vacíos sin `ida` y en solo ida.
   */
  filtrosRegreso: FiltrosRegreso;
}

/** Las cinco cajas de «Filtrar por» más el código, tal como se aplican juntas. */
export interface FiltrosAplicados {
  horaDesde: string;
  horaHasta: string;
  precioMinimo: number | null;
  precioMaximo: number | null;
  clase: ClaseVuelo | null;
  tipo: TipoVuelo | null;
  duracionMaxima: number | null;
  codigo: number | null;
}

/** Los filtros del paso de regreso del flujo 2: un juego propio, copiado de la lista al elegir. */
export interface FiltrosRegreso {
  horaDesde: string;
  horaHasta: string;
  precioMinimo: number | null;
  precioMaximo: number | null;
  clase: ClaseVuelo | null;
  duracionMaxima: number | null;
}

export const FILTROS_REGRESO_VACIOS: FiltrosRegreso = {
  horaDesde: '',
  horaHasta: '',
  precioMinimo: null,
  precioMaximo: null,
  clase: null,
  duracionMaxima: null,
};

/**
 * Lo que `/vuelos` guarda en la URL en el flujo 2 (plan de la 014, §4.2): los criterios, el orden y
 * la página de la lista, y, con un vuelo elegido, `ida`, los filtros, el orden y la página del
 * regreso (`r*`) y `vuelta` o `soloIda`.
 */
export interface EstadoViajeAbierto {
  criterios: CriteriosBusqueda;
  orden: OrdenBusqueda;
  pagina: number;
  ida: number | null;
  filtrosRegreso: FiltrosRegreso;
  ordenRegreso: OrdenBusqueda;
  paginaRegreso: number;
  vuelta: number | null;
  /** «Continuar solo con ida»; sin `ida`, o con `vuelta`, no cuenta */
  soloIda: boolean;
}
