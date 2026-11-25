import { Clase } from '../../common/enums/clase.enum';
import type { EtiquetaReserva } from '../dominio/reglas-reserva';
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
