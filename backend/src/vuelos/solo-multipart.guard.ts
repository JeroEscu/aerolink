import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';

export const MENSAJE_SOLO_MULTIPART =
  'Envía los datos como multipart/form-data.';

/**
 * Deja pasar solo peticiones `multipart/form-data` (contrato de POST /api/admin/vuelos).
 * Corre antes del interceptor de archivos, así que un JSON no llega a las reglas.
 */
@Injectable()
export class SoloMultipartGuard implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const peticion = contexto
      .switchToHttp()
      .getRequest<{ is: (tipo: string) => string | false | null }>();
    if (!peticion.is('multipart/form-data')) {
      throw new ErrorApi(
        415,
        CODIGOS_ERROR.TIPO_CONTENIDO_NO_SOPORTADO,
        MENSAJE_SOLO_MULTIPART,
      );
    }
    return true;
  }
}
