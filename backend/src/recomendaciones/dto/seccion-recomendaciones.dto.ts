import { VueloRecomendadoDto } from './vuelo-recomendado.dto';

/** Respuesta de `POST /recomendaciones/seccion` (Buscar vuelos, P3a). */
export class SeccionRecomendacionesDto {
  /** Había una recomendación sin ver con vuelos válidos antes de marcarla vista. */
  aviso: boolean;
  vuelos: VueloRecomendadoDto[];
}
