import { Clase } from '../../common/enums/clase.enum';
import type { EtiquetaReserva } from '../dominio/reglas-reserva';
import { HoraVueloDto } from '../../vuelos/dto/hora-vuelo.dto';
import { VueloListaReservaDto } from './reserva.dto';
import { ReintegroDto, ReservaDto } from './reserva.dto';

/** Etiquetas que puede traer una compra de la pestaña Compras. */
export type EtiquetaCompra = Extract<
  EtiquetaReserva,
  'PAGADA' | 'ELIGE_SOLUCION'
>;

export class TarjetaCompraDto {
  tipo: 'CREDITO' | 'DEBITO';
  ultimos4: string;
}

/** Respuesta de POST /api/pagos/*: una compra PAGADA por vuelo, en orden ascendente de código de vuelo. */
export class CompraConfirmadaDto {
  compras: ReservaDto[];
  /** Dígitos enteros (DAT-3). */
  total: string;
  tarjeta: TarjetaCompraDto;
}

/** Un viajero con el check-in confirmado, para «Descargar pasabordo» (HU23-V13). */
export class PasabordoCompraDto {
  idTiquete: string;
  nombre: string;
  /** Fila y letra, «14C». */
  silla: string;
}

/**
 * Check-in de una compra (HU-23, CK5): `DISPONIBLE` muestra «Check-in online»;
 * `NO_HABILITADO`, la fecha de apertura; `COMPLETO`, «Descargar pasabordo»;
 * `NO_APLICA` si el vuelo se canceló o la ventana ya cerró.
 */
export class CheckinCompraDto {
  estado: 'DISPONIBLE' | 'NO_HABILITADO' | 'COMPLETO' | 'NO_APLICA';
  /** Solo en `NO_HABILITADO`, en la zona del origen. */
  apertura: HoraVueloDto | null;
  /** Algún viajero ya hizo el check-in. */
  conCheckin: boolean;
  /** Los viajeros con el check-in confirmado, con su silla. */
  pasabordos: PasabordoCompraDto[];
}

/** Una compra en la pestaña Compras de «Mis viajes». */
export class CompraListaDto {
  id: string;
  codigo: string;
  vuelo: VueloListaReservaDto;
  clase: Clase;
  pasajeros: number;
  /** Dígitos enteros (DAT-3). */
  total: string;
  /** Faltan más de 1 hora para la salida (L2): se puede cancelar. Falso en las pendientes de solución. */
  cancelable: boolean;
  /** PAGADA, o ELIGE_SOLUCION si el vuelo se canceló y el comprador aún puede elegir (020). */
  etiqueta: EtiquetaCompra;
  /** ISO 8601: hasta cuándo puede elegir la solución; nulo si no es ELIGE_SOLUCION. */
  plazoSolucion: string | null;
  checkin: CheckinCompraDto;
}

/** Respuesta de GET /api/compras. */
export class PaginaComprasDto {
  elementos: CompraListaDto[];
  total: number;
  pagina: number;
  tamano: number;
}

/** Respuesta de POST /api/compras/:id/cancelacion (HU-18). */
export class CompraCanceladaDto {
  compra: ReservaDto;
  reintegro: ReintegroDto;
}
