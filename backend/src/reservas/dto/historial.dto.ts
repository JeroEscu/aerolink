import { Clase } from '../../common/enums/clase.enum';
import type { EtiquetaReserva } from '../dominio/reglas-reserva';
import { VueloListaReservaDto } from './reserva.dto';

/** Etiquetas que puede traer una entrada del historial (L4). */
export type EtiquetaHistorial = Extract<
  EtiquetaReserva,
  | 'VENCIDA'
  | 'CANCELADA'
  | 'REALIZADA'
  | 'CANCELADA_AEROLINEA'
  | 'REEMBOLSADA_AUTOMATICAMENTE'
>;

/** Una entrada de la pestaña Historial de «Mis viajes» (HU-19). */
export class HistorialItemDto {
  id: string;
  codigo: string;
  etiqueta: EtiquetaHistorial;
  vuelo: VueloListaReservaDto;
  clase: Clase;
  pasajeros: number;
  /** Dígitos enteros (DAT-3). */
  total: string;
}

/** Respuesta de GET /api/historial. */
export class PaginaHistorialDto {
  elementos: HistorialItemDto[];
  total: number;
  pagina: number;
  tamano: number;
}
