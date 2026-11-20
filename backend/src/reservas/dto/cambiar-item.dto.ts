import { ValidateIf } from 'class-validator';
import { Clase } from '../../common/enums/clase.enum';
import { Cumple } from '../../common/validaciones/cumple';
import {
  MENSAJE_CAMBIO_ITEM,
  MENSAJE_CLASE,
  MENSAJE_PASAJEROS,
  esPasajeros,
} from './validaciones-reserva';

/**
 * Cuerpo de PATCH /api/carrito/items/:id (N7): la clase, los pasajeros o ambos;
 * al menos uno.
 */
export class CambiarItemDto {
  /** Se valida si viene, o si no viene ninguno de los dos (para dar el aviso). */
  @ValidateIf(
    (o: CambiarItemDto) => o.clase !== undefined || o.pasajeros === undefined,
  )
  @Cumple(
    (v) => Object.values(Clase).includes(v as Clase),
    (args) => (args.value === undefined ? MENSAJE_CAMBIO_ITEM : MENSAJE_CLASE),
  )
  clase?: Clase;

  @ValidateIf((o: CambiarItemDto) => o.pasajeros !== undefined)
  @Cumple(esPasajeros, MENSAJE_PASAJEROS)
  pasajeros?: number;
}
