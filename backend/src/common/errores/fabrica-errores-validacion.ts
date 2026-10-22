import { ValidationError } from 'class-validator';
import { CODIGOS_ERROR } from './codigos-error';
import { ErrorApi, ErrorCampo } from './error-api';

export const MENSAJE_VALIDACION = 'Revisa los datos enviados.';
export const MENSAJE_CAMPO_NO_PERMITIDO = 'Este campo no está permitido.';
export const MENSAJE_VALOR_NO_VALIDO = 'El valor no es válido.';

/**
 * Los mensajes por defecto de class-validator están en inglés y empiezan por el
 * nombre de la propiedad ("correo must be an email"). Los DTO deben definir su
 * propio `message` en español (con mayúscula inicial); si no, se usa uno genérico.
 */
function esMensajePorDefecto(mensaje: string, propiedad: string): boolean {
  return (
    mensaje.startsWith(`${propiedad} `) ||
    mensaje.startsWith('each value in ') ||
    mensaje.startsWith('nested property ') ||
    mensaje.startsWith('property ')
  );
}

function aplanar(errores: ValidationError[], prefijo = ''): ErrorCampo[] {
  const resultado: ErrorCampo[] = [];
  for (const error of errores) {
    const campo = prefijo ? `${prefijo}.${error.property}` : error.property;
    for (const [clave, mensaje] of Object.entries(error.constraints ?? {})) {
      if (clave === 'whitelistValidation') {
        resultado.push({ campo, mensaje: MENSAJE_CAMPO_NO_PERMITIDO });
      } else if (esMensajePorDefecto(mensaje, error.property)) {
        resultado.push({ campo, mensaje: MENSAJE_VALOR_NO_VALIDO });
      } else {
        resultado.push({ campo, mensaje });
      }
    }
    if (error.children?.length) {
      resultado.push(...aplanar(error.children, campo));
    }
  }
  return resultado;
}

/** `exceptionFactory` del ValidationPipe: produce el error 400 con el formato único. */
export function fabricaErroresValidacion(errores: ValidationError[]): ErrorApi {
  return new ErrorApi(
    400,
    CODIGOS_ERROR.VALIDACION,
    MENSAJE_VALIDACION,
    aplanar(errores),
  );
}
