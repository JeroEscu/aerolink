import { HoraVueloDto } from './hora-vuelo.dto';
import { PrecioVueloDto } from './precio-vuelo.dto';

export type EfectoPromocion =
  'APLICA' | 'SIN_EFECTO' | 'DESACTIVADA' | 'VUELO_NO_PROGRAMADO';

export class PromocionDeVueloDto {
  id: string;
  porcentaje: number;
  efecto: EfectoPromocion;
  /** Hora de Colombia, `dd/MM/aaaa HH:mm` (DAT-2). */
  fechaCreacion: string;
}

/** Respuesta de GET /api/admin/vuelos/:codigo/promociones (HU13-V4). */
export class PromocionesVueloDto {
  codigo: number;
  /** Estado efectivo (V4). */
  estado: string;
  tipo: string;
  origen: string;
  destino: string;
  salida: HoraVueloDto;
  costoEconomica: number;
  costoPrimera: number;
  /** Las dos clases sin cupo; `false` si el vuelo no está PROGRAMADO. */
  agotado: boolean;
  /** Precio que ve hoy un cliente; `null` si el vuelo no está PROGRAMADO. */
  precio: PrecioVueloDto | null;
  /** Activas por porcentaje descendente, luego desactivadas de la más nueva a la más antigua. */
  promociones: PromocionDeVueloDto[];
}

/** Respuesta 200 de desactivar una promoción. */
export class PromocionDesactivadaDto {
  id: string;
  codigo: number;
  /** Precio vigente tras desactivar. */
  precio: PrecioVueloDto;
}
