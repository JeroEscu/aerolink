import { Transform } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';
import { Clase } from '../../common/enums/clase.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { Cumple } from '../../common/validaciones/cumple';
import {
  DURACION_MAXIMA_HORAS,
  MAX_PASAJEROS,
  TAMANO_MAXIMO_BUSQUEDA,
} from '../constantes-vuelos';
import {
  MENSAJE_FECHA,
  MENSAJE_HORA,
  MENSAJE_ID_CIUDAD,
  esFechaIso,
  esHoraHHmm,
  esIdCiudad,
} from './validaciones-vuelo';

/** Orden de los resultados (Clarificación 4). */
export enum OrdenBusqueda {
  SALIDA = 'SALIDA',
  PRECIO_ASC = 'PRECIO_ASC',
  PRECIO_DESC = 'PRECIO_DESC',
}

/**
 * Tipo de viaje del flujo 1 (U15); sin él, la búsqueda es abierta (flujo 2).
 * Con cualquiera de los dos, día exacto, origen y destino son obligatorios.
 */
export enum TipoViaje {
  SOLO_IDA = 'SOLO_IDA',
  IDA_Y_VUELTA = 'IDA_Y_VUELTA',
}

/** Los parámetros de la URL llegan como texto: se convierten a número antes de validar. */
const aNumero = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && /^\d{1,15}$/.test(value) ? Number(value) : value;

const entreEnteros =
  (minimo: number, maximo: number) =>
  (valor: unknown): boolean =>
    typeof valor === 'number' &&
    Number.isInteger(valor) &&
    valor >= minimo &&
    valor <= maximo;

/** Consulta de GET /api/vuelos: todos los criterios son opcionales (U1). */
export class BuscarVuelosDto {
  @IsOptional()
  @Cumple(esIdCiudad, MENSAJE_ID_CIUDAD)
  origen?: string;

  @IsOptional()
  @Cumple(esIdCiudad, MENSAJE_ID_CIUDAD)
  destino?: string;

  /** Día calendario en la hora del origen, `AAAA-MM-DD`. */
  @IsOptional()
  @Cumple(esFechaIso, MENSAJE_FECHA)
  fechaDesde?: string;

  @IsOptional()
  @Cumple(esFechaIso, MENSAJE_FECHA)
  fechaHasta?: string;

  /** Hora de salida en la zona del origen, `HH:mm`. */
  @IsOptional()
  @Cumple(esHoraHHmm, MENSAJE_HORA)
  horaDesde?: string;

  @IsOptional()
  @Cumple(esHoraHHmm, MENSAJE_HORA)
  horaHasta?: string;

  /** Pesos enteros (M1); límite inclusivo, mismo precio final que `precioMaximo` (E3). */
  @IsOptional()
  @Transform(aNumero)
  @Cumple(
    entreEnteros(1, 99_999_999),
    'El precio mínimo debe ser un número entero de 1 a 99.999.999.',
  )
  precioMinimo?: number;

  /** Pesos enteros (M1). */
  @IsOptional()
  @Transform(aNumero)
  @Cumple(
    entreEnteros(1, 99_999_999),
    'El precio máximo debe ser un número entero de 1 a 99.999.999.',
  )
  precioMaximo?: number;

  @IsOptional()
  @IsEnum(Clase, { message: 'La clase debe ser ECONOMICA o PRIMERA.' })
  clase?: Clase;

  @IsOptional()
  @IsEnum(TipoVuelo, {
    message: 'El tipo debe ser NACIONAL o INTERNACIONAL.',
  })
  tipo?: TipoVuelo;

  /** Horas enteras. */
  @IsOptional()
  @Transform(aNumero)
  @Cumple(
    entreEnteros(1, DURACION_MAXIMA_HORAS),
    `La duración máxima debe ser un número entero de horas, de 1 a ${DURACION_MAXIMA_HORAS}.`,
  )
  duracionMaxima?: number;

  /** Por defecto 1; siempre filtra por cupos (Clarificación 1). */
  @IsOptional()
  @Transform(aNumero)
  @Cumple(
    entreEnteros(1, MAX_PASAJEROS),
    `Los pasajeros deben ser un número entero de 1 a ${MAX_PASAJEROS}.`,
  )
  pasajeros?: number;

  @IsOptional()
  @Transform(aNumero)
  @Cumple(
    entreEnteros(1, 999_999_999),
    'El código del vuelo debe ser un número entero positivo.',
  )
  codigo?: number;

  /** Flujo 1: exige día exacto, origen y destino; `IDA_Y_VUELTA` exige además `fechaRegreso` (U12, U15). */
  @IsOptional()
  @IsEnum(TipoViaje, {
    message: 'El tipo de viaje debe ser SOLO_IDA o IDA_Y_VUELTA.',
  })
  tipoViaje?: TipoViaje;

  /** Día del regreso, `AAAA-MM-DD`. Solo se valida y se guarda: no filtra la ida. */
  @IsOptional()
  @Cumple(esFechaIso, MENSAJE_FECHA)
  fechaRegreso?: string;

  /** Código del vuelo de ida: lista su regreso (ruta invertida, salida posterior a su llegada). */
  @IsOptional()
  @Transform(aNumero)
  @Cumple(
    entreEnteros(1, 999_999_999),
    'El código del vuelo de ida debe ser un número entero positivo.',
  )
  regresoDe?: number;

  /**
   * Comprobación del vuelo elegido del flujo 2: devuelve ese vuelo si sigue
   * disponible para los pasajeros. Nunca se guarda (U15).
   */
  @IsOptional()
  @Transform(aNumero)
  @Cumple(
    entreEnteros(1, 999_999_999),
    'El código del vuelo elegido debe ser un número entero positivo.',
  )
  elegido?: number;

  @IsOptional()
  @IsEnum(OrdenBusqueda, {
    message: 'El orden debe ser SALIDA, PRECIO_ASC o PRECIO_DESC.',
  })
  orden?: OrdenBusqueda;

  @IsOptional()
  @Transform(aNumero)
  @Cumple(
    entreEnteros(1, 1_000_000),
    'La página debe ser un número entero de 1 en adelante.',
  )
  pagina?: number;

  @IsOptional()
  @Transform(aNumero)
  @Cumple(
    entreEnteros(1, TAMANO_MAXIMO_BUSQUEDA),
    `El tamaño de página debe ser un número entero de 1 a ${TAMANO_MAXIMO_BUSQUEDA}.`,
  )
  tamano?: number;
}
