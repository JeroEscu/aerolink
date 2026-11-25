import { HoraVueloDto } from './hora-vuelo.dto';

/** Respuesta 201 de POST /api/admin/vuelos (HU09-V5). */
export class VueloProgramadoDto {
  codigo: number;
  tipo: string;
  origen: string;
  destino: string;
  duracionMinutos: number;
  salida: HoraVueloDto;
  llegada: HoraVueloDto;
  costoEconomica: number;
  costoPrimera: number;
  /** URL de la imagen mostrada: la propia, la de la ciudad destino o la genérica. */
  imagenUrl: string;
  /** Verdadero si se envió una imagen válida pero el almacenamiento falló (Clarificación 7). */
  imagenOmitida: boolean;
}
