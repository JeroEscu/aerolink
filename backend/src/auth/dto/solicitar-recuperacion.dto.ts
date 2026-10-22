import { Transform } from 'class-transformer';
import {
  MENSAJE_CORREO_INVALIDO,
  esCorreoValido,
} from '../../common/validaciones/correo';
import { Cumple } from '../../common/validaciones/cumple';

/** Cuerpo de POST /api/auth/recuperar-contrasena (solo el correo). */
export class SolicitarRecuperacionDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @Cumple(esCorreoValido, MENSAJE_CORREO_INVALIDO)
  correo: string;
}
