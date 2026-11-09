import { EstadoVuelo, HoraVuelo, TipoVuelo } from './vuelo';

/** Precio vigente de un vuelo: porcentaje aplicado (la mayor activa) y precios finales en pesos. */
export interface PrecioVuelo {
  porcentaje: number | null;
  ECONOMICA: number;
  PRIMERA: number;
}

/**
 * Efecto de una promoción en el precio (HU13-V4): la que aplica, activa sin efecto porque hay una
 * mayor, desactivada (no se reactiva) o activa de un vuelo que ya no está programado.
 */
export type EfectoPromocion = 'APLICA' | 'SIN_EFECTO' | 'DESACTIVADA' | 'VUELO_NO_PROGRAMADO';

export interface PromocionDeVuelo {
  id: string;
  porcentaje: number;
  efecto: EfectoPromocion;
  /** dd/MM/aaaa HH:mm en hora de Colombia */
  fechaCreacion: string;
}

/** `GET /api/admin/vuelos/:codigo/promociones`. */
export interface PromocionesVuelo {
  codigo: number;
  /** Estado efectivo (V4) */
  estado: EstadoVuelo;
  tipo: TipoVuelo;
  origen: string;
  destino: string;
  salida: HoraVuelo;
  costoEconomica: number;
  costoPrimera: number;
  /** Las dos clases sin cupo; false si el vuelo no está PROGRAMADO */
  agotado: boolean;
  /** Precio que ve hoy un cliente; null si el vuelo no está PROGRAMADO */
  precio: PrecioVuelo | null;
  promociones: PromocionDeVuelo[];
}

/** Respuesta 201 de `POST /api/admin/vuelos/:codigo/promociones`. */
export interface PromocionCreada {
  id: string;
  codigo: number;
  origen: string;
  destino: string;
  salida: HoraVuelo;
  porcentaje: number;
  costoEconomica: number;
  costoPrimera: number;
  /** Precio vigente tras crear */
  precio: PrecioVuelo;
  /** false si ya había una activa de porcentaje igual o mayor: esta no tiene efecto */
  aplica: boolean;
}

/** Respuesta 200 de `POST /api/admin/vuelos/:codigo/promociones/:id/desactivar`. */
export interface PromocionDesactivada {
  id: string;
  codigo: number;
  /** Precio vigente tras desactivar */
  precio: PrecioVuelo;
}
