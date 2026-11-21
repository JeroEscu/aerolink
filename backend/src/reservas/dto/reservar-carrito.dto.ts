import { Type } from 'class-transformer';
import { IsUUID, ValidateNested } from 'class-validator';
import { Cumple } from '../../common/validaciones/cumple';
import { MAX_ITEMS_CARRITO } from '../dominio/reglas-carrito';
import { ViajeroDto } from './viajero.dto';
import {
  MENSAJE_ID_ITEM,
  MENSAJE_ITEMS,
  MENSAJE_PRECIO,
  MENSAJE_VIAJEROS,
  esListaDeIdsUnicos,
  esListaDeViajeros,
  esPrecioEnDigitos,
} from './validaciones-reserva';

/** Un ítem del carrito que se reserva o paga: el precio que el cliente vio y sus viajeros. */
export class ItemCarritoViajerosDto {
  @IsUUID(undefined, { message: MENSAJE_ID_ITEM })
  id: string;

  /** Dígitos enteros (DAT-3): el precio por tiquete de la continuación. */
  @Cumple(esPrecioEnDigitos, MENSAJE_PRECIO)
  precioTiquete: string;

  /** Su cantidad debe ser la de pasajeros del ítem (lo revisa el servicio). */
  @Cumple(esListaDeViajeros, MENSAJE_VIAJEROS)
  @ValidateNested({ each: true, message: MENSAJE_VIAJEROS })
  @Type(() => ViajeroDto)
  viajeros: ViajeroDto[];
}

/** Cuerpo de POST /api/carrito/reservas (N4): de 1 a 10 ítems distintos con sus viajeros. */
export class ReservarCarritoDto {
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
