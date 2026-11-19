import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { Cumple } from '../../common/validaciones/cumple';
import { ViajeroDto } from './viajero.dto';
import {
  MENSAJE_VIAJEROS,
  MENSAJE_VUELOS,
  esCodigoVuelo,
  esListaDeVuelos,
  esListaDeViajeros,
} from './validaciones-reserva';

/** Cuerpo de POST /api/reservas/validacion-viajeros. */
export class ValidarViajerosDto {
  /** Códigos de uno o dos vuelos distintos. */
  @Cumple(
    (v) =>
      esListaDeVuelos((e) => e)(v) && (v as unknown[]).every(esCodigoVuelo),
    MENSAJE_VUELOS,
  )
  vuelos: number[];

  @Cumple(esListaDeViajeros, MENSAJE_VIAJEROS)
  @ValidateNested({ each: true, message: MENSAJE_VIAJEROS })
  @Type(() => ViajeroDto)
  viajeros: ViajeroDto[];
}
