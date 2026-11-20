import { IsUUID } from 'class-validator';
import { MAX_ITEMS_CARRITO } from '../dominio/reglas-carrito';
import { Cumple } from '../../common/validaciones/cumple';
import {
  MENSAJE_ID_ITEM,
  MENSAJE_ITEMS,
  esListaDeIdsUnicos,
} from './validaciones-reserva';

/** Cuerpo de POST /api/carrito/continuacion (C3): de 1 a 10 ids únicos de ítems seleccionados. */
export class ContinuarCarritoDto {
  @Cumple(esListaDeIdsUnicos((e) => e, 1, MAX_ITEMS_CARRITO), MENSAJE_ITEMS)
  @IsUUID(undefined, { each: true, message: MENSAJE_ID_ITEM })
  items: string[];
}
