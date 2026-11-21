import { IsUUID } from 'class-validator';
import { Cumple } from '../../common/validaciones/cumple';
import { MAX_ITEMS_CARRITO } from '../dominio/reglas-carrito';
import {
  MENSAJE_ID_RESERVA,
  MENSAJE_ID_TARJETA,
  MENSAJE_RESERVAS,
  esListaDeIdsUnicos,
} from './validaciones-reserva';

/** Cuerpo de POST /api/pagos/reservas: la tarjeta y de 1 a 10 ids únicos de reservas vigentes. */
export class PagarReservasDto {
  @IsUUID(undefined, { message: MENSAJE_ID_TARJETA })
  idTarjeta: string;

  @Cumple(esListaDeIdsUnicos((e) => e, 1, MAX_ITEMS_CARRITO), MENSAJE_RESERVAS)
  @IsUUID(undefined, { each: true, message: MENSAJE_ID_RESERVA })
  reservas: string[];
}
