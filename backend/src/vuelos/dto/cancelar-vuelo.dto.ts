import { Cumple } from '../../common/validaciones/cumple';
import { MENSAJE_VERSION } from './validaciones-vuelo';

const esVersionNumerica = (v: unknown): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 2147483647;

/** Cuerpo JSON de POST /api/admin/vuelos/:codigo/cancelar. */
export class CancelarVueloDto {
  /** Versión que el administrador cargó (V7): entero mayor o igual a 1. */
  @Cumple(esVersionNumerica, MENSAJE_VERSION)
  version: number;
}

/** Respuesta 200 de la cancelación. */
export class VueloCanceladoDto {
  codigo: number;
  estado: string;
  version: number;
  promocionesDesactivadas: number;
}
