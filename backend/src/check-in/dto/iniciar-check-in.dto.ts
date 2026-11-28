import { Transform, Type } from 'class-transformer';
import { IsUUID, ValidateNested } from 'class-validator';
import { MAX_PASAJEROS } from '../../vuelos/constantes-vuelos';
import {
  MENSAJE_CORREO_INVALIDO,
  esCorreoValido,
} from '../../common/validaciones/correo';
import { Cumple } from '../../common/validaciones/cumple';
import {
  MENSAJE_DOCUMENTO_CHECKIN,
  esDocumentoDeCheckin,
  normalizarDocumentoDeEntrada,
} from './buscar-reserva.dto';

export const MENSAJE_BLOQUES = `Marca de 1 a ${MAX_PASAJEROS} viajeros distintos.`;
export const MENSAJE_ID_TIQUETE = 'El viajero no es válido.';

/** Un viajero marcado: su documento y el correo donde recibirá el pasabordo (CK13). */
export class BloqueCheckinDto {
  @IsUUID(undefined, { message: MENSAJE_ID_TIQUETE })
  idTiquete: string;

  @Transform(normalizarDocumentoDeEntrada)
  @Cumple(esDocumentoDeCheckin, MENSAJE_DOCUMENTO_CHECKIN)
  documento: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @Cumple(esCorreoValido, MENSAJE_CORREO_INVALIDO)
  correo: string;
}

const sinRepetidos = (v: unknown): boolean =>
  Array.isArray(v) &&
  v.length >= 1 &&
  v.length <= MAX_PASAJEROS &&
  new Set((v as BloqueCheckinDto[]).map((b) => b?.idTiquete)).size === v.length;

/** Cuerpo de POST /api/check-in/iniciar: de 1 a 5 bloques, sin viajeros repetidos. */
export class IniciarCheckinDto {
  @Cumple(sinRepetidos, MENSAJE_BLOQUES)
  @ValidateNested({ each: true, message: MENSAJE_BLOQUES })
  @Type(() => BloqueCheckinDto)
  bloques: BloqueCheckinDto[];
}
