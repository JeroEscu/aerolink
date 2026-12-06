export type EstadoVuelo = 'PROGRAMADO' | 'REALIZADO' | 'CANCELADO';
export type TipoVuelo = 'NACIONAL' | 'INTERNACIONAL';
export type ClaseVuelo = 'PRIMERA' | 'ECONOMICA';

/** `GET /api/ciudades` (público). */
export interface Ciudad {
  id: string;
  nombre: string;
  codigoPais: string;
  zonaHoraria: string;
  habilitadaInternacional: boolean;
  /** Imagen predeterminada de la ciudad, o la genérica si no tiene (E4). */
  imagenUrl: string;
}

/** Hora de un vuelo ya formateada por el backend en la zona de su ciudad. */
export interface HoraVuelo {
  /** ISO 8601 en UTC */
  instante: string;
  /** dd/MM/aaaa */
  fecha: string;
  /** HH:mm */
  hora: string;
  ciudad: string;
  /** Por ejemplo «UTC-5» */
  zona: string;
}

/** `GET /api/admin/vuelos/calculo`. */
export interface CalculoVuelo {
  zonaOrigen: string;
  tipo: TipoVuelo | null;
  duracionMinutos: number | null;
  salida: HoraVuelo | null;
  llegada: HoraVuelo | null;
}

export interface DatosCalculo {
  /** V13: el tipo se elige; el cálculo valida la ruta contra él */
  tipo: TipoVuelo;
  idOrigen: string;
  idDestino?: string;
  /** AAAA-MM-DD */
  fecha?: string;
  /** HH:mm */
  hora?: string;
}

/** Datos del formulario de `POST /api/admin/vuelos` (multipart). */
export interface DatosProgramarVuelo {
  tipo: TipoVuelo;
  idOrigen: string;
  idDestino: string;
  fecha: string;
  hora: string;
  /** Solo dígitos */
  costoEconomica: string;
  costoPrimera: string;
  imagen: File | null;
}

/** Respuesta 201 de `POST /api/admin/vuelos`. */
export interface VueloProgramado {
  codigo: number;
  tipo: TipoVuelo;
  origen: string;
  destino: string;
  duracionMinutos: number;
  salida: HoraVuelo;
  llegada: HoraVuelo;
  costoEconomica: number;
  costoPrimera: number;
  imagenUrl: string;
  imagenOmitida: boolean;
}

export interface FilaVuelo {
  codigo: number;
  origen: string;
  destino: string;
  tipo: TipoVuelo;
  salida: HoraVuelo;
  estado: EstadoVuelo;
  costoEconomica: number;
  costoPrimera: number;
  /** null si el vuelo no está PROGRAMADO */
  cupos: { PRIMERA: number; ECONOMICA: number } | null;
  /** Porcentaje de la promoción activa, o null */
  promocion: number | null;
  /** Hay tiquetes de reservas pagadas o reservas vigentes (V5): ya no se puede editar */
  tieneVentas: boolean;
  /** Para el bloqueo optimista de la edición y la cancelación */
  version: number;
}

/**
 * Datos del vuelo que necesitan los diálogos de cancelar y de fuerza mayor. Los cumplen tanto una
 * fila de la lista como el vuelo de la pantalla de edición.
 */
export type VueloDialogo = Pick<
  FilaVuelo,
  'codigo' | 'origen' | 'destino' | 'tipo' | 'salida' | 'version'
>;

/** Qué se puede hacer en la pantalla de edición (`GET /api/admin/vuelos/:codigo`). */
export type ModoEdicion = 'DATOS' | 'CON_VENTAS' | 'LECTURA';

/** `GET /api/admin/vuelos/:codigo`: datos de la pantalla de edición (HU-10). */
export interface VueloEdicion {
  codigo: number;
  /** Estado efectivo (V4) */
  estado: EstadoVuelo;
  tipo: TipoVuelo;
  idOrigen: string;
  origen: string;
  idDestino: string;
  destino: string;
  /** AAAA-MM-DD, en el calendario del origen */
  fecha: string;
  /** HH:mm, en la zona del origen */
  hora: string;
  salida: HoraVuelo;
  llegada: HoraVuelo;
  duracionMinutos: number;
  costoEconomica: number;
  costoPrimera: number;
  imagenUrl: string;
  /** Solo es cierto con imagen propia: la predeterminada no cuenta. */
  tieneImagen: boolean;
  /** La que se usa al quitar la propia: la de la ciudad de destino o la genérica (E4). */
  imagenPredeterminadaUrl: string;
  version: number;
  modo: ModoEdicion;
}

/** Valores de un vuelo antes o después de editarlo. */
export interface DatosEditados {
  salida: HoraVuelo;
  llegada: HoraVuelo;
  costoEconomica: number;
  costoPrimera: number;
  imagenUrl: string;
}

/** Respuesta 200 de `PATCH /api/admin/vuelos/:codigo`. */
export interface VueloEditado {
  codigo: number;
  origen: string;
  destino: string;
  version: number;
  duracionMinutos: number;
  antes: DatosEditados;
  ahora: DatosEditados;
  /** La imagen nueva no se pudo guardar; los demás cambios sí */
  imagenOmitida: boolean;
}

/** Campos de `PATCH /api/admin/vuelos/:codigo` (multipart); solo viajan los definidos. */
export interface DatosEditarVuelo {
  version: number;
  /** AAAA-MM-DD */
  fecha?: string;
  /** HH:mm */
  hora?: string;
  /** Solo dígitos */
  costoEconomica?: string;
  costoPrimera?: string;
  quitarImagen?: boolean;
  imagen?: File | null;
}

export interface PaginaVuelos {
  elementos: FilaVuelo[];
  total: number;
  pagina: number;
  tamano: number;
}

export interface FiltrosVuelos {
  estado: EstadoVuelo | null;
  tipo: TipoVuelo | null;
  idOrigen: string | null;
  idDestino: string | null;
  /** AAAA-MM-DD */
  fechaDesde: string | null;
  fechaHasta: string | null;
  /** Código exacto del vuelo. */
  codigo: number | null;
}

export const FILTROS_VACIOS: FiltrosVuelos = {
  estado: null,
  tipo: null,
  idOrigen: null,
  idDestino: null,
  fechaDesde: null,
  fechaHasta: null,
  codigo: null,
};

/** Formato «$3.350.000» (pesos, sin decimales). */
export function formatoPesos(valor: number): string {
  return `$${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(valor)}`;
}

/** Formato «11 h 05 min», «45 min» o «2 h». */
export function formatoDuracion(minutos: number): string {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (horas === 0) {
    return `${resto} min`;
  }
  return resto === 0 ? `${horas} h` : `${horas} h ${String(resto).padStart(2, '0')} min`;
}

/** Elemento de `GET /api/vuelos/destacados` (público). La salida está en la hora del origen. */
export interface VueloDestacado {
  codigo: number;
  tipo: TipoVuelo;
  origen: string;
  destino: string;
  salida: HoraVuelo;
  /** Costo base de la clase «desde»: económica, o primera si la económica no tiene cupos */
  costoDesde: number;
  /** Porcentaje de la mayor promoción vigente, o null */
  promocion: number | null;
  /** Precio final de esa clase con la promoción (igual al costo si no hay) */
  precioDesde: number;
  imagenUrl: string;
}

export interface ClaseFicha {
  /** Costo base */
  costo: number;
  /** Precio final con la promoción vigente (igual al costo si no hay) */
  precio: number;
  cupos: number;
}

/** `GET /api/vuelos/:codigo` (público). `clases` es null en CANCELADO y REALIZADO. */
export interface FichaVuelo {
  codigo: number;
  estado: EstadoVuelo;
  tipo: TipoVuelo;
  origen: string;
  destino: string;
  salida: HoraVuelo;
  llegada: HoraVuelo;
  duracionMinutos: number;
  imagenUrl: string;
  /** Solo un PROGRAMADO fuera del cierre de ventas: único caso con acción de compra */
  visible: boolean;
  agotado: boolean;
  /** Porcentaje de la mayor promoción vigente; null si no hay y en CANCELADO y REALIZADO */
  promocion: number | null;
  clases: { ECONOMICA: ClaseFicha; PRIMERA: ClaseFicha } | null;
}

/** Respuesta 200 de `POST /api/admin/vuelos/:codigo/cancelar` (HU-11). */
export interface VueloCancelado {
  codigo: number;
  estado: EstadoVuelo;
  version: number;
  promocionesDesactivadas: number;
}

/** `GET /api/admin/vuelos/:codigo/ventas`: lo que impide cancelar sin más (V5). */
export interface VentasVuelo {
  tiquetesPagados: number;
  reservasSinPagar: number;
  /** Reservas pagadas con tiquetes sin solución: las que quedarían pendientes de elegir (E6) */
  reservasPagadas: number;
  /** Ya no hay tiempo para elegir (`ahora >= plazo`): se reembolsaría de inmediato (E7) */
  sinVentana: boolean;
}
