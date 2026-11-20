import { Type } from 'class-transformer';
import { IsEnum, ValidateNested } from 'class-validator';
import { Clase } from '../../common/enums/clase.enum';
import { Cumple } from '../../common/validaciones/cumple';
import {
  MENSAJE_CLASE,
  MENSAJE_CODIGO_VUELO,
  MENSAJE_PASAJEROS,
  MENSAJE_VUELOS,
  esCodigoVuelo,
  esListaDeVuelos,
  esPasajeros,
} from './validaciones-reserva';

/** Un vuelo de la cotización con la clase elegida. */
export class VueloCotizadoDto {
  @Cumple(esCodigoVuelo, MENSAJE_CODIGO_VUELO)
  codigo: number;

  @IsEnum(Clase, { message: MENSAJE_CLASE })
  clase: Clase;
}

/** Cuerpo de POST /api/reservas/cotizacion. */
export class CotizarReservaDto {
  @Cumple(esPasajeros, MENSAJE_PASAJEROS)
  pasajeros: number;

  /** `[0]` es la ida y `[1]`, el regreso; los códigos no se repiten. */
  @Cumple(
    esListaDeVuelos((e) => (e as VueloCotizadoDto | null)?.codigo),
    MENSAJE_VUELOS,
  )
  @ValidateNested({ each: true, message: MENSAJE_VUELOS })
  @Type(() => VueloCotizadoDto)
  vuelos: VueloCotizadoDto[];
}
