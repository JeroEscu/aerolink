import { Transform } from 'class-transformer';
import { Cumple } from '../../common/validaciones/cumple';
import {
  CODIGOS_MOTIVO,
  OTRO_MOTIVO_MAXIMO,
  OTRO_MOTIVO_MINIMO,
} from '../dominio/motivos-fuerza-mayor';
import type { MotivoFuerzaMayor } from '../dominio/motivos-fuerza-mayor';
import { MENSAJE_VERSION } from './validaciones-vuelo';

export const MENSAJE_MOTIVO = 'Elige un motivo de la lista.';
export const MENSAJE_OTRO_MOTIVO = `Escribe el motivo, de ${OTRO_MOTIVO_MINIMO} a ${OTRO_MOTIVO_MAXIMO} caracteres.`;
export const MENSAJE_OTRO_MOTIVO_PROHIBIDO =
  'Solo se escribe el motivo cuando eliges «Otro».';

const esVersionNumerica = (v: unknown): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 2147483647;

const esMotivo = (v: unknown): boolean =>
  typeof v === 'string' && CODIGOS_MOTIVO.includes(v as MotivoFuerzaMayor);

const esTextoDeOtro = (v: unknown): boolean =>
  typeof v === 'string' &&
  v.length >= OTRO_MOTIVO_MINIMO &&
  v.length <= OTRO_MOTIVO_MAXIMO;

/**
 * Cuerpo JSON de POST /api/admin/vuelos/:codigo/fuerza-mayor (E5, E6): el
 * administrador solo elige el motivo; la solución de cada reserva la elige el
 * comprador.
 */
export class ConfirmarFuerzaMayorDto {
  /** Versión que el administrador cargó (V7): entero mayor o igual a 1. */
  @Cumple(esVersionNumerica, MENSAJE_VERSION)
  version: number;

  /** Uno de los 8 códigos de E5. */
  @Cumple(esMotivo, MENSAJE_MOTIVO)
  motivo: MotivoFuerzaMayor;

  /**
   * Obligatorio con `OTRO` (se recorta y debe tener de 10 a 300 caracteres) y
   * prohibido con cualquier otro motivo. Con un motivo no válido no se valida
   * (el error ya sale en `motivo`).
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @Cumple(
    (valor, args) => {
      const motivo = (args.object as ConfirmarFuerzaMayorDto).motivo;
      if (!esMotivo(motivo)) {
        return true;
      }
      if (motivo === 'OTRO') {
        return esTextoDeOtro(valor);
      }
      return valor === undefined || valor === null;
    },
    (args) =>
      (args.object as ConfirmarFuerzaMayorDto).motivo === 'OTRO'
        ? MENSAJE_OTRO_MOTIVO
        : MENSAJE_OTRO_MOTIVO_PROHIBIDO,
  )
  otroMotivo?: string;
}

/* ---------- Salida de POST /api/admin/vuelos/:codigo/fuerza-mayor ---------- */

export class ResultadoFuerzaMayorDto {
  codigo: number;
  estado: string;
  version: number;
  /** Texto del motivo: el de la lista o el escrito con «Otro». */
  motivo: string;
  tituloNoticia: string;
  /** Ya no había tiempo para elegir: se reembolsó de inmediato (E7). */
  sinVentana: boolean;
  /** Compradores a los que se les avisó (con ventana) o se les reembolsó (sin ventana). */
  compradoresAvisados: number;
  /** Reservas pagadas que quedan esperando la solución del comprador. */
  reservasPendientes: number;
  reservasReembolsadas: number;
  tiquetesReembolsados: number;
  /** Dígitos enteros (DAT-3). */
  totalReembolsado: string;
  reservasSinPagarCanceladas: number;
  promocionesDesactivadas: number;
}
