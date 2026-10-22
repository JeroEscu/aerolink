import {
  MENSAJE_CONTRASENA_INVALIDA,
  esContrasenaValida,
} from '../../common/validaciones/contrasena';
import { Cumple } from '../../common/validaciones/cumple';
import { TokenRecuperacionDto } from './token-recuperacion.dto';

/** Cuerpo de POST /api/auth/restablecer-contrasena. La contraseña sigue RNF-03. */
export class RestablecerContrasenaDto extends TokenRecuperacionDto {
  @Cumple(esContrasenaValida, MENSAJE_CONTRASENA_INVALIDA)
  contrasena: string;
}
