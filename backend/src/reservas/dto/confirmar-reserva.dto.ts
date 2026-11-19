import { Type } from 'class-transformer';
import { IsEnum, ValidateNested } from 'class-validator';
import { Clase } from '../../common/enums/clase.enum';
import { Cumple } from '../../common/validaciones/cumple';
import { ViajeroDto } from './viajero.dto';
import {
  MENSAJE_CLASE,
  MENSAJE_CODIGO_VUELO,
  MENSAJE_PRECIO,
  MENSAJE_VIAJEROS,
  MENSAJE_VUELOS,
  esCodigoVuelo,
  esListaDeVuelos,
  esListaDeViajeros,
  esPrecioEnDigitos,
} from './validaciones-reserva';

/** Un vuelo de la confirmación: la clase y el precio que el cliente vio. */
export class VueloConfirmadoDto {
  @Cumple(esCodigoVuelo, MENSAJE_CODIGO_VUELO)
  codigo: number;

  @IsEnum(Clase, { message: MENSAJE_CLASE })
  clase: Clase;

  /** Dígitos enteros (DAT-3): el precio por tiquete de la cotización. */
  @Cumple(esPrecioEnDigitos, MENSAJE_PRECIO)
  precioTiquete: string;
}

/** Cuerpo de POST /api/reservas. La cantidad de pasajeros es el largo de `viajeros`. */
export class ConfirmarReservaDto {
  @Cumple(
    esListaDeVuelos((e) => (e as VueloConfirmadoDto | null)?.codigo),
    MENSAJE_VUELOS,
  )
  @ValidateNested({ each: true, message: MENSAJE_VUELOS })
  @Type(() => VueloConfirmadoDto)
  vuelos: VueloConfirmadoDto[];

  @Cumple(esListaDeViajeros, MENSAJE_VIAJEROS)
  @ValidateNested({ each: true, message: MENSAJE_VIAJEROS })
  @Type(() => ViajeroDto)
  viajeros: ViajeroDto[];
}
