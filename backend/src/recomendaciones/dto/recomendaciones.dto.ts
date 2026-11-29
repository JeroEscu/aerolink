import { VueloRecomendadoDto } from './vuelo-recomendado.dto';

export type EstadoRecomendaciones =
  'SIN_HISTORIAL' | 'SIN_VUELOS' | 'CON_VUELOS';

/** Respuesta de `POST /recomendaciones/apertura` y `/actualizacion` (CU-30). */
export class RecomendacionesDto {
  estado: EstadoRecomendaciones;
  vuelos: VueloRecomendadoDto[];
  /** Se guardó una recomendación nueva en esta petición (RC3, P9a). */
  nueva: boolean;
}
