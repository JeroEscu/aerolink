import { Transform, Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { TipoResolucion } from '../../common/enums/tipo-resolucion.enum';
import { Cumple } from '../../common/validaciones/cumple';
import { MENSAJE_VERSION } from './validaciones-vuelo';
import { HoraVueloDto } from './hora-vuelo.dto';

export const MOTIVO_MINIMO = 10;
export const MOTIVO_MAXIMO = 300;
export const MAX_RESOLUCIONES = 250;

export const MENSAJE_MOTIVO = `El motivo debe tener entre ${MOTIVO_MINIMO} y ${MOTIVO_MAXIMO} caracteres.`;
export const MENSAJE_ID_TIQUETE = 'El tiquete no es válido.';
export const MENSAJE_TIPO_RESOLUCION =
  'Elige una solución: reprogramar, reubicar o reintegrar.';
export const MENSAJE_RESOLUCIONES = `Envía entre 0 y ${MAX_RESOLUCIONES} resoluciones, una por tiquete.`;
export const MENSAJE_VUELO_NUEVO_OBLIGATORIO = 'Elige el vuelo nuevo.';
export const MENSAJE_VUELO_NUEVO_PROHIBIDO = 'Reintegrar no lleva vuelo nuevo.';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const esVersionNumerica = (v: unknown): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 2147483647;

const esMotivo = (v: unknown): boolean =>
  typeof v === 'string' &&
  v.length >= MOTIVO_MINIMO &&
  v.length <= MOTIVO_MAXIMO;

const esIdTiquete = (v: unknown): boolean =>
  typeof v === 'string' && UUID.test(v);

const esTipoResolucion = (v: unknown): boolean =>
  Object.values(TipoResolucion).includes(v as TipoResolucion);

const esCodigoVuelo = (v: unknown): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 2147483647;

/** Hasta 250 resoluciones y ningún tiquete repetido. */
const esListaResoluciones = (v: unknown): boolean =>
  Array.isArray(v) &&
  v.length <= MAX_RESOLUCIONES &&
  new Set(v.map((r: { idTiquete?: unknown }) => r?.idTiquete)).size ===
    v.length;

/** Una resolución del lote: un tiquete y su solución. */
export class ResolucionDto {
  @Cumple(esIdTiquete, MENSAJE_ID_TIQUETE)
  idTiquete: string;

  @Cumple(esTipoResolucion, MENSAJE_TIPO_RESOLUCION)
  tipo: TipoResolucion;

  /**
   * Obligatorio en REPROGRAMAR y REUBICAR; prohibido en REINTEGRAR. Con un tipo
   * no válido no se valida (el error ya sale en `tipo`).
   */
  @Cumple(
    (valor, args) => {
      const tipo = (args.object as ResolucionDto).tipo;
      if (!esTipoResolucion(tipo)) {
        return true;
      }
      if (tipo === TipoResolucion.REINTEGRAR) {
        return valor === undefined || valor === null;
      }
      return esCodigoVuelo(valor);
    },
    (args) =>
      (args.object as ResolucionDto).tipo === TipoResolucion.REINTEGRAR
        ? MENSAJE_VUELO_NUEVO_PROHIBIDO
        : MENSAJE_VUELO_NUEVO_OBLIGATORIO,
  )
  codigoVueloNuevo?: number;
}

/** Cuerpo JSON de POST /api/admin/vuelos/:codigo/fuerza-mayor. */
export class ConfirmarFuerzaMayorDto {
  /** Versión que el administrador cargó (V7): entero mayor o igual a 1. */
  @Cumple(esVersionNumerica, MENSAJE_VERSION)
  version: number;

  /** Se recorta (espacios al inicio y al final) antes de contar 10 a 300. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @Cumple(esMotivo, MENSAJE_MOTIVO)
  motivo: string;

  @Cumple(esListaResoluciones, MENSAJE_RESOLUCIONES)
  @ValidateNested({ each: true, message: MENSAJE_RESOLUCIONES })
  @Type(() => ResolucionDto)
  resoluciones: ResolucionDto[];
}

/* ---------- Salida de GET /api/admin/vuelos/:codigo/fuerza-mayor ---------- */

export class VueloFuerzaMayorDto {
  codigo: number;
  origen: string;
  destino: string;
  tipo: string;
  salida: HoraVueloDto;
  estado: string;
  version: number;
}

export class ConteosFuerzaMayorDto {
  tiquetesPagados: number;
  economica: number;
  primera: number;
  reservasConPagados: number;
  reservasSinPagar: number;
}

export class ViajeroFuerzaMayorDto {
  idViajero: string;
  nombres: string;
  apellidos: string;
  menor: boolean;
  /**
   * `md5(tipo_documento|documento)`: permite comparar documentos (J4) sin
   * mostrarlos. No protege el dato; solo evita exponerlo en pantalla.
   */
  claveDocumento: string;
  /** Años cumplidos con la fecha de Colombia. */
  edad: number;
}

export class TiqueteFuerzaMayorDto {
  idTiquete: string;
  clase: string;
  /** Dígitos enteros (DAT-3). */
  precioPagado: string;
  /** Últimos 4 dígitos de la tarjeta del PAGO de la cadena; `null` si no se halla. */
  tarjetaUltimos4: string | null;
  viajero: ViajeroFuerzaMayorDto;
}

export class ReservaFuerzaMayorDto {
  idReserva: string;
  codigoReserva: string;
  idCliente: string;
  /** «Nombres Apellidos»; sin correo ni documento. */
  comprador: string;
  incluyeMenor: boolean;
  tiquetes: TiqueteFuerzaMayorDto[];
}

export class CandidatoFuerzaMayorDto {
  codigo: number;
  origen: string;
  destino: string;
  tipo: string;
  salida: HoraVueloDto;
  accion: 'REPROGRAMAR' | 'REUBICAR';
  cupos: { ECONOMICA: number; PRIMERA: number };
}

export class OcupacionFuerzaMayorDto {
  idCliente: string;
  codigoVuelo: number;
  tiquetesPagados: number;
}

export class DocumentosActivosFuerzaMayorDto {
  codigoVuelo: number;
  /** Claves de los tiquetes que cuentan como venta de cualquier cliente (J4). */
  claves: string[];
}

export class PantallaFuerzaMayorDto {
  vuelo: VueloFuerzaMayorDto;
  conteos: ConteosFuerzaMayorDto;
  reservas: ReservaFuerzaMayorDto[];
  candidatos: CandidatoFuerzaMayorDto[];
  ocupacion: OcupacionFuerzaMayorDto[];
  documentosActivos: DocumentosActivosFuerzaMayorDto[];
}

/* ---------- Salida de POST /api/admin/vuelos/:codigo/fuerza-mayor ---------- */

export class ResultadoFuerzaMayorDto {
  codigo: number;
  estado: string;
  version: number;
  motivo: string;
  tituloNoticia: string;
  reprogramados: number;
  reubicados: number;
  reintegrados: number;
  /** Dígitos enteros (DAT-3). */
  totalReintegrado: string;
  cuposUsados: { codigo: number; ECONOMICA: number; PRIMERA: number }[];
  reservasNuevas: number;
  reservasSinPagarCanceladas: number;
  promocionesDesactivadas: number;
}
