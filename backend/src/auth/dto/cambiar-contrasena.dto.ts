import { IsString, MaxLength, MinLength } from 'class-validator';
import {
  MENSAJE_CONTRASENA_INVALIDA,
  esContrasenaValida,
} from '../../common/validaciones/contrasena';
import { Cumple } from '../../common/validaciones/cumple';

export const MENSAJE_CONFIRMACION_DISTINTA = 'Las contraseñas no coinciden.';

/** Cuerpo de POST /api/auth/cambiar-contrasena. La nueva sigue RNF-03. */
export class CambiarContrasenaDto {
  @IsString({ message: 'Escribe tu contraseña actual.' })
  @MinLength(1, { message: 'Escribe tu contraseña actual.' })
  @MaxLength(64, { message: 'Escribe tu contraseña actual.' })
  contrasenaActual: string;

  @Cumple(esContrasenaValida, MENSAJE_CONTRASENA_INVALIDA)
  contrasenaNueva: string;

  @Cumple(
    (valor, args) =>
      typeof valor === 'string' &&
      valor === (args.object as CambiarContrasenaDto).contrasenaNueva,
    MENSAJE_CONFIRMACION_DISTINTA,
  )
  confirmacionContrasena: string;
}
