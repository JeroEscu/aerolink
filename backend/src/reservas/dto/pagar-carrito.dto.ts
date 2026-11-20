import { Type } from 'class-transformer';
import { IsUUID, ValidateNested } from 'class-validator';
import { Cumple } from '../../common/validaciones/cumple';
import { MAX_ITEMS_CARRITO } from '../dominio/reglas-carrito';
import { ItemCarritoViajerosDto } from './reservar-carrito.dto';
import {
  MENSAJE_ID_TARJETA,
  MENSAJE_ITEMS,
  esListaDeIdsUnicos,
} from './validaciones-reserva';

/** Cuerpo de POST /api/pagos/carrito: la tarjeta y de 1 a 10 ítems distintos con su precio y viajeros. */
export class PagarCarritoDto {
  @IsUUID(undefined, { message: MENSAJE_ID_TARJETA })
  idTarjeta: string;

  @Cumple(
    esListaDeIdsUnicos(
      (e) => (e as ItemCarritoViajerosDto | null)?.id,
      1,
      MAX_ITEMS_CARRITO,
    ),
    MENSAJE_ITEMS,
  )
  @ValidateNested({ each: true, message: MENSAJE_ITEMS })
  @Type(() => ItemCarritoViajerosDto)
  items: ItemCarritoViajerosDto[];
}
