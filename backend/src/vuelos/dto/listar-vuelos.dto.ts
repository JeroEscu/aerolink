import { Transform } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';
import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { Cumple } from '../../common/validaciones/cumple';
import {
  MENSAJE_CODIGO_VUELO,
  MENSAJE_FECHA,
  MENSAJE_ID_CIUDAD,
  aNumero,
  entreEnteros,
  esFechaIso,
  esIdCiudad,
} from './validaciones-vuelo';

/** Consulta de GET /api/admin/vuelos: filtros y página (U7). */
export class ListarVuelosDto {
  @IsOptional()
  @IsEnum(EstadoVuelo, {
    message: 'El estado debe ser PROGRAMADO, REALIZADO o CANCELADO.',
  })
  estado?: EstadoVuelo;

  @IsOptional()
  @IsEnum(TipoVuelo, {
    message: 'El tipo debe ser NACIONAL o INTERNACIONAL.',
  })
  tipo?: TipoVuelo;

  @IsOptional()
  @Cumple(esIdCiudad, MENSAJE_ID_CIUDAD)
  idOrigen?: string;

  @IsOptional()
  @Cumple(esIdCiudad, MENSAJE_ID_CIUDAD)
  idDestino?: string;

  /** Código exacto del vuelo. */
  @IsOptional()
  @Transform(aNumero)
  @Cumple(entreEnteros(1, 999_999_999), MENSAJE_CODIGO_VUELO)
  codigo?: number;

  /** Día calendario en la hora del origen, `AAAA-MM-DD`. */
  @IsOptional()
  @Cumple(esFechaIso, MENSAJE_FECHA)
  fechaDesde?: string;

  @IsOptional()
  @Cumple(esFechaIso, MENSAJE_FECHA)
  fechaHasta?: string;

  /** Los parámetros de la URL llegan como texto: se convierten antes de validar. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @Cumple(
    (valor) =>
      typeof valor === 'number' &&
      Number.isInteger(valor) &&
      valor >= 1 &&
      valor <= 1_000_000,
    'La página debe ser un número entero de 1 en adelante.',
  )
  pagina?: number;
}
