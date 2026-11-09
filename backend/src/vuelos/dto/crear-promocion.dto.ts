import { Cumple } from '../../common/validaciones/cumple';
import { HoraVueloDto } from './hora-vuelo.dto';
import { PrecioVueloDto } from './precio-vuelo.dto';

export const MENSAJE_PORCENTAJE =
  'El porcentaje debe ser un número entero entre 1 y 90.';

const esPorcentaje = (v: unknown): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 90;

/** Cuerpo JSON de POST /api/admin/vuelos/:codigo/promociones. */
export class CrearPromocionDto {
  /** Entero de 1 a 90 (P3). Un texto como "25" no se convierte: es 400. */
  @Cumple(esPorcentaje, MENSAJE_PORCENTAJE)
  porcentaje: number;
}

/** Respuesta 201 de crear una promoción. */
export class PromocionCreadaDto {
  id: string;
  codigo: number;
  origen: string;
  destino: string;
  salida: HoraVueloDto;
  porcentaje: number;
  costoEconomica: number;
  costoPrimera: number;
  /** Precio vigente tras crear (con la mayor activa). */
  precio: PrecioVueloDto;
  /** `false` si ya había una activa de porcentaje igual o mayor: esta no tiene efecto. */
  aplica: boolean;
}
