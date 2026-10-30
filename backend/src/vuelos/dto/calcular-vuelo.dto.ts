import { IsOptional } from 'class-validator';
import { Cumple } from '../../common/validaciones/cumple';
import { HoraVueloDto } from './hora-vuelo.dto';
import {
  MENSAJE_FECHA,
  MENSAJE_HORA,
  MENSAJE_ID_CIUDAD,
  esFechaIso,
  esHoraHHmm,
  esIdCiudad,
} from './validaciones-vuelo';

/** Consulta de GET /api/admin/vuelos/calculo: solo `idOrigen` es obligatorio. */
export class CalcularVueloDto {
  @Cumple(esIdCiudad, MENSAJE_ID_CIUDAD)
  idOrigen: string;

  @IsOptional()
  @Cumple(esIdCiudad, MENSAJE_ID_CIUDAD)
  idDestino?: string;

  @IsOptional()
  @Cumple(esFechaIso, MENSAJE_FECHA)
  fecha?: string;

  @IsOptional()
  @Cumple(esHoraHHmm, MENSAJE_HORA)
  hora?: string;
}

/** Respuesta de GET /api/admin/vuelos/calculo («Datos calculados», HU09-V1 a V3). */
export class CalculoVueloDto {
  /** Zona del origen en la fecha pedida (o la de hoy), por ejemplo `UTC-5`. */
  zonaOrigen: string;
  tipo: string | null;
  duracionMinutos: number | null;
  salida: HoraVueloDto | null;
  llegada: HoraVueloDto | null;
}
