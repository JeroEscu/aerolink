import { Cumple } from '../../common/validaciones/cumple';
import {
  RECARGA_MAXIMA,
  RECARGA_MINIMA,
  montoRecargaValido,
} from '../dominio/reglas-billetera';
import { formatoPesos } from '../dominio/formato-pesos';

export const MENSAJE_MONTO_RECARGA = `El monto debe estar entre $ ${formatoPesos(RECARGA_MINIMA)} y $ ${formatoPesos(RECARGA_MAXIMA)}.`;

/** Cuerpo de POST /api/billetera/tarjetas/:id/recargas (CU-24). */
export class RecargarDto {
  @Cumple(montoRecargaValido, MENSAJE_MONTO_RECARGA)
  monto: number;
}
