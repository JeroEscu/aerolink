import { Transform } from 'class-transformer';
import { Cumple } from '../../common/validaciones/cumple';
import { normalizarDocumentoCheckin } from '../dominio/documento-checkin';

export const MENSAJE_CODIGO_RESERVA =
  'Escribe el código de tu reserva, por ejemplo R000123.';
export const MENSAJE_DOCUMENTO_CHECKIN =
  'El número de documento debe tener de 5 a 20 letras o números.';

const CODIGO_RESERVA = /^R\d{6,}$/;
const DOCUMENTO = /^[A-Z0-9]{5,20}$/;

/** `normalizarDocumentoCheckin`, solo si el valor es texto. */
export const normalizarDocumentoDeEntrada = ({
  value,
}: {
  value: unknown;
}): unknown =>
  typeof value === 'string' ? normalizarDocumentoCheckin(value) : value;

export const esDocumentoDeCheckin = (v: unknown): boolean =>
  typeof v === 'string' && DOCUMENTO.test(v);

/** Cuerpo de POST /api/check-in/rapido (CK3): código de reserva y un documento. */
export class BuscarReservaDto {
  /** Sin distinguir mayúsculas ni espacios de los extremos. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Cumple(
    (v) => typeof v === 'string' && CODIGO_RESERVA.test(v),
    MENSAJE_CODIGO_RESERVA,
  )
  codigoReserva: string;

  /** Sin tipo; se normaliza (mayúsculas, sin tildes, espacios ni guiones). */
  @Transform(normalizarDocumentoDeEntrada)
  @Cumple(esDocumentoDeCheckin, MENSAJE_DOCUMENTO_CHECKIN)
  documento: string;
}
