import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { IsOptional } from 'class-validator';
import { Cumple } from '../../common/validaciones/cumple';
import { HoraVueloDto } from './hora-vuelo.dto';
import {
  MENSAJE_FECHA,
  MENSAJE_HORA,
  MENSAJE_ID_CIUDAD,
  MENSAJE_TIPO,
  esFechaIso,
  esHoraHHmm,
  esIdCiudad,
  esTipoVuelo,
} from './validaciones-vuelo';

/** Consulta de GET /api/admin/vuelos/calculo: `idOrigen` y `tipo` son obligatorios. */
export class CalcularVueloDto {
  @Cumple(esTipoVuelo, MENSAJE_TIPO)
  tipo: TipoVuelo;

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
