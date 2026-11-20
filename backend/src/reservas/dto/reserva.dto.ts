import { Clase } from '../../common/enums/clase.enum';
import { HoraVueloDto } from '../../vuelos/dto/hora-vuelo.dto';
import { VueloReservaDto } from './cotizacion.dto';

/** Etiqueta de una reserva: una RESERVADA con vencimiento pasado es VENCIDA (V5). */
export type EtiquetaReserva = 'RESERVADA' | 'VENCIDA' | 'CANCELADA';

export class ViajeroReservaDto {
  nombres: string;
  apellidos: string;
  tipoDocumento: string;
  documento: string;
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
  fechaVencimiento: string;
  fechaCancelacion: string | null;
  /** Verdadero con la etiqueta RESERVADA. */
  puedeCancelar: boolean;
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
