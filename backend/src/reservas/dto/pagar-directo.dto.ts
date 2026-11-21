import { Type } from 'class-transformer';
import { IsUUID, ValidateNested } from 'class-validator';
import { Cumple } from '../../common/validaciones/cumple';
import { VueloConfirmadoDto } from './confirmar-reserva.dto';
import { ViajeroDto } from './viajero.dto';
import {
  MENSAJE_ID_TARJETA,
  MENSAJE_VIAJEROS,
  MENSAJE_VUELOS,
  esListaDeVuelos,
  esListaDeViajeros,
} from './validaciones-reserva';

/**
 * Cuerpo de POST /api/pagos/directo (compra directa desde el resumen, N3): la
 * tarjeta, uno o dos vuelos distintos con su precio y los viajeros. La cantidad
 * de pasajeros es el largo de `viajeros`.
 */
export class PagarDirectoDto {
  @IsUUID(undefined, { message: MENSAJE_ID_TARJETA })
  idTarjeta: string;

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
