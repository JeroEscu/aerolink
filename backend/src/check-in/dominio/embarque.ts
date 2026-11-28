import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { EMBARQUE_ANTES_MIN } from '../constantes-check-in';

/**
 * Instante de embarque (CK8): la salida menos 40 min (nacional) o 60 min
 * (internacional). Se formatea en la zona del origen con `horaVuelo`.
 */
export function horaEmbarque(salida: Date, tipo: TipoVuelo): Date {
  return new Date(salida.getTime() - EMBARQUE_ANTES_MIN[tipo] * 60_000);
}
