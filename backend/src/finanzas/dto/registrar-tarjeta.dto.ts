import { Transform } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';
import { TipoTarjeta } from '../../common/enums/tipo-tarjeta.enum';
import { Cumple } from '../../common/validaciones/cumple';
import { esNombrePersonaValido } from '../../common/validaciones/datos-personales';
import {
  RECARGA_MAXIMA,
  RECARGA_MINIMA,
  saldoInicialValido,
} from '../dominio/reglas-billetera';

export const MENSAJE_TIPO_TARJETA = 'Elige si es crédito o débito.';
export const MENSAJE_NUMERO_TARJETA = 'El número debe tener 16 dígitos.';
export const MENSAJE_MES = 'Elige el mes y el año de vencimiento.';
export const MENSAJE_ANIO = 'Elige el mes y el año de vencimiento.';
export const MENSAJE_TITULAR =
  'Escribe de 2 a 60 letras. Solo se admiten tildes, espacios, apóstrofo y guion.';
export const MENSAJE_SALDO_INICIAL = `El saldo inicial debe estar entre $ ${RECARGA_MINIMA.toLocaleString('es-CO')} y $ ${RECARGA_MAXIMA.toLocaleString('es-CO')}.`;

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const esEnteroEntre = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** Cuerpo de POST /api/billetera/tarjetas (CU-23). */
export class RegistrarTarjetaDto {
  @IsEnum(TipoTarjeta, { message: MENSAJE_TIPO_TARJETA })
  tipo: TipoTarjeta;

  /** El frontend quita los espacios; el backend exige 16 dígitos tal cual. */
  @Cumple(
    (v) => typeof v === 'string' && /^[0-9]{16}$/.test(v),
    MENSAJE_NUMERO_TARJETA,
  )
  numero: string;

  @Cumple((v) => esEnteroEntre(v, 1, 12), MENSAJE_MES)
  mesVencimiento: number;

  /** El tope real (año actual + 20) depende de la fecha y lo valida el servicio. */
  @Cumple((v) => esEnteroEntre(v, 1900, 9999), MENSAJE_ANIO)
  anioVencimiento: number;

  @Transform(recortar)
  @Cumple(
    (v) => esNombrePersonaValido(v) && [...(v as string)].length >= 2,
    MENSAJE_TITULAR,
  )
  titular: string;

  @IsOptional()
  @Cumple(saldoInicialValido, MENSAJE_SALDO_INICIAL)
  saldoInicial?: number;
}
