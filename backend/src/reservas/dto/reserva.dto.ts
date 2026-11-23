import { Clase } from '../../common/enums/clase.enum';
import { HoraVueloDto } from '../../vuelos/dto/hora-vuelo.dto';
import { VueloReservaDto } from './cotizacion.dto';

/** Etiqueta de una reserva: una RESERVADA con vencimiento pasado es VENCIDA (V5). */
export type EtiquetaReserva = 'RESERVADA' | 'VENCIDA' | 'CANCELADA' | 'PAGADA';

export class ViajeroReservaDto {
  nombres: string;
  apellidos: string;
  tipoDocumento: string;
  documento: string;
}

export class MovimientoReservaDto {
  tipo: 'PAGO' | 'REINTEGRO';
  /** Dígitos enteros (DAT-3). */
  monto: string;
  /** ISO 8601. */
  fecha: string;
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string };
}

/** Reintegro de una compra cancelada o por cancelar (L3). */
export class ReintegroDto {
  /** Dígitos enteros (DAT-3). */
  monto: string;
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string };
}

/** Vista previa de cancelar una compra PAGADA por salir (HU-18). */
export class CancelacionCompraDto {
  cancelable: boolean;
  /** Mensaje de `HU18-V3`; nulo si se puede cancelar. */
  motivoNoCancelable: string | null;
  /** Lo que se reintegraría; nulo si no es cancelable. */
  reintegroPrevisto: ReintegroDto | null;
}

/** Detalle de una reserva (GET /api/reservas/:id y respuestas de confirmar y cancelar). */
export class ReservaDto {
  id: string;
  codigo: string;
  etiqueta: EtiquetaReserva;
  vuelo: VueloReservaDto;
  clase: Clase;
  viajeros: ViajeroReservaDto[];
  /** Dígitos enteros (DAT-3): el precio congelado de un tiquete. */
  precioTiquete: string;
  porcentajeDescuento: number;
  pasajeros: number;
  /** Dígitos enteros (DAT-3). */
  total: string;
  /** ISO 8601. */
  fechaCreacion: string;
  /** Nulo en una compra directa (nunca fue reserva). */
  fechaVencimiento: string | null;
  fechaCancelacion: string | null;
  /** ISO 8601; solo PAGADA. */
  fechaPago: string | null;
  /** Costo de la clase sin promoción, dígitos enteros (DAT-3). */
  costoTiquete: string;
  /** Solo RESERVADA vigente: precio de hoy por tiquete (aviso del precio congelado); nulo en las demás. */
  precioActualTiquete: string | null;
  /** Verdadero con la etiqueta RESERVADA. */
  puedeCancelar: boolean;
  /** Verdadero con una RESERVADA vigente. */
  puedePagar: boolean;
  /** PAGO y REINTEGRO de la compra (y de sus antecesoras); vacío salvo PAGADA. */
  movimientos: MovimientoReservaDto[];
  /** Verdadero si hubo pago (`fecha_pago` no nulo): es una compra, también la derivada de V10. */
  esCompra: boolean;
  /** Solo PAGADA con el vuelo por salir; nulo en las demás. */
  cancelacionCompra: CancelacionCompraDto | null;
}

/** Respuesta de POST /api/reservas: una reserva por vuelo, en el orden de la petición. */
export class ReservasCreadasDto {
  reservas: ReservaDto[];
}

export class VueloListaReservaDto {
  codigo: number;
  origen: string;
  destino: string;
  salida: HoraVueloDto;
}

/** Una reserva en la pestaña Reservas de «Mis viajes». */
export class ReservaListaDto {
  id: string;
  codigo: string;
  vuelo: VueloListaReservaDto;
  clase: Clase;
  pasajeros: number;
  /** Dígitos enteros (DAT-3). */
  total: string;
  /** ISO 8601. */
  fechaVencimiento: string;
  venceHoy: boolean;
}

/** Respuesta de GET /api/reservas. */
export class PaginaReservasDto {
  elementos: ReservaListaDto[];
  total: number;
  pagina: number;
  tamano: number;
}
