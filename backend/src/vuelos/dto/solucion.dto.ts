import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { TipoResolucion } from '../../common/enums/tipo-resolucion.enum';
import { Cumple } from '../../common/validaciones/cumple';
import { MAX_TIQUETES_POR_CLIENTE_Y_VUELO } from '../constantes-vuelos';
import { HoraVueloDto } from './hora-vuelo.dto';

/** Una reserva tiene como máximo los tiquetes que RF-20 permite por vuelo. */
export const MAX_SOLUCIONES = MAX_TIQUETES_POR_CLIENTE_Y_VUELO;

export const MENSAJE_ID_TIQUETE = 'El tiquete no es válido.';
export const MENSAJE_TIPO_SOLUCION =
  'Elige una solución: reprogramar, reubicar o reembolsar.';
export const MENSAJE_SOLUCIONES = `Envía entre 1 y ${MAX_SOLUCIONES} soluciones, una por tiquete.`;
export const MENSAJE_VUELO_NUEVO_OBLIGATORIO = 'Elige el vuelo nuevo.';
export const MENSAJE_VUELO_NUEVO_PROHIBIDO = 'Reembolsar no lleva vuelo nuevo.';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const esIdTiquete = (v: unknown): boolean =>
  typeof v === 'string' && UUID.test(v);

const esTipoSolucion = (v: unknown): boolean =>
  Object.values(TipoResolucion).includes(v as TipoResolucion);

const esCodigoVuelo = (v: unknown): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 2147483647;

/** De 1 a `MAX_SOLUCIONES` elementos y ningún tiquete repetido. */
const esListaSoluciones = (v: unknown): boolean =>
  Array.isArray(v) &&
  v.length >= 1 &&
  v.length <= MAX_SOLUCIONES &&
  new Set(v.map((s: { idTiquete?: unknown }) => s?.idTiquete)).size ===
    v.length;

/** La solución de un tiquete. */
export class SolucionTiqueteDto {
  @Cumple(esIdTiquete, MENSAJE_ID_TIQUETE)
  idTiquete: string;

  @Cumple(esTipoSolucion, MENSAJE_TIPO_SOLUCION)
  tipo: TipoResolucion;

  /**
   * Obligatorio en REPROGRAMAR y REUBICAR; prohibido en REINTEGRAR (el
   * reembolso). Con un tipo no válido no se valida (el error ya sale en `tipo`).
   */
  @Cumple(
    (valor, args) => {
      const tipo = (args.object as SolucionTiqueteDto).tipo;
      if (!esTipoSolucion(tipo)) {
        return true;
      }
      if (tipo === TipoResolucion.REINTEGRAR) {
        return valor === undefined || valor === null;
      }
      return esCodigoVuelo(valor);
    },
    (args) =>
      (args.object as SolucionTiqueteDto).tipo === TipoResolucion.REINTEGRAR
        ? MENSAJE_VUELO_NUEVO_PROHIBIDO
        : MENSAJE_VUELO_NUEVO_OBLIGATORIO,
  )
  codigoVueloNuevo?: number;
}

/** Cuerpo JSON de POST /api/reservas/:id/solucion (E6): la solución de todos los viajeros. */
export class ConfirmarSolucionDto {
  @Cumple(esListaSoluciones, MENSAJE_SOLUCIONES)
  @ValidateNested({ each: true, message: MENSAJE_SOLUCIONES })
  @Type(() => SolucionTiqueteDto)
  soluciones: SolucionTiqueteDto[];
}

/* ---------- Salida de GET /api/reservas/:id/solucion ---------- */

export class VueloSolucionDto {
  codigo: number;
  origen: string;
  destino: string;
  tipo: string;
  salida: HoraVueloDto;
}

export class ViajeroSolucionDto {
  idTiquete: string;
  nombres: string;
  apellidos: string;
  menor: boolean;
  /** Años cumplidos con la fecha de Colombia. */
  edad: number;
  clase: string;
  /** Dígitos enteros (DAT-3). */
  precioPagado: string;
  /**
   * Candidatos que este viajero no puede usar: su documento ya tiene un tiquete
   * activo allí (J4) o el comprador ya tiene el máximo de tiquetes allí (RF-20).
   * El frontend no los ofrece. No se exponen documentos ni claves.
   */
  vuelosNoDisponibles: number[];
}

export class CandidatoSolucionDto {
  codigo: number;
  origen: string;
  destino: string;
  tipo: string;
  salida: HoraVueloDto;
  accion: 'REPROGRAMAR' | 'REUBICAR';
  cupos: { ECONOMICA: number; PRIMERA: number };
}

export class OcupacionSolucionDto {
  codigoVuelo: number;
  /** Tiquetes pagados del comprador en ese candidato, antes de esta solución (RF-20). */
  tiquetesPagados: number;
}

export class TarjetaSolucionDto {
  tipo: string;
  /** Últimos 4 dígitos de la tarjeta del PAGO de la cadena. */
  ultimos4: string;
}

export class PaginaSolucionDto {
  idReserva: string;
  codigoReserva: string;
  vuelo: VueloSolucionDto;
  /** Texto de la noticia de la cancelación; nulo si no se puede leer. */
  motivo: string | null;
  /** Instante límite en UTC (ISO 8601): salida menos 1 h o 3 h (E6). */
  plazo: string;
  tarjeta: TarjetaSolucionDto;
  incluyeMenor: boolean;
  viajeros: ViajeroSolucionDto[];
  candidatos: CandidatoSolucionDto[];
  ocupacion: OcupacionSolucionDto[];
}

/* ---------- Salida de POST /api/reservas/:id/solucion ---------- */

export class ReservaNuevaSolucionDto {
  id: string;
  codigoReserva: string;
  codigoVuelo: number;
}

export class ResultadoSolucionDto {
  idReserva: string;
  codigoReserva: string;
  reprogramados: number;
  reubicados: number;
  reembolsados: number;
  /** Dígitos enteros (DAT-3). */
  totalReembolsado: string;
  reservasNuevas: ReservaNuevaSolucionDto[];
}
