import { Transform } from 'class-transformer';
import { Cumple } from '../../common/validaciones/cumple';
import { ViajeroCheckinDto } from './resumen-check-in.dto';

export const MENSAJE_SILLA_INVALIDA =
  'Elige una silla con fila y letra, por ejemplo 18D.';

const ETIQUETA_SILLA = /^\d{1,2}[A-Z]$/;

/** Cuerpo de PUT /api/check-in/tiquetes/:idTiquete/silla (SL1): la etiqueta de la silla elegida. */
export class CambiarSillaDto {
  /** Sin distinguir mayúsculas ni espacios de los extremos. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Cumple(
    (v) => typeof v === 'string' && ETIQUETA_SILLA.test(v),
    MENSAJE_SILLA_INVALIDA,
  )
  silla: string;
}

/** Respuesta del cambio: el token vigente y el viajero con su silla. */
export class CambioSillaDto {
  token: string;
  viajero: ViajeroCheckinDto;
}
