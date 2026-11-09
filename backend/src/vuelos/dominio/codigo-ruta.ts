import { CODIGOS_ERROR } from '../../common/errores/codigos-error';
import { ErrorApi } from '../../common/errores/error-api';
import { MENSAJE_VUELO_NO_ENCONTRADO } from '../disponibilidad.service';

/** `:codigo` debe ser un entero de hasta 9 dígitos; si no, 404 como si no existiera. */
export function codigoDeRuta(valor: string): number {
  if (!/^\d{1,9}$/.test(valor)) {
    throw new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_VUELO_NO_ENCONTRADO,
    );
  }
  return Number(valor);
}
