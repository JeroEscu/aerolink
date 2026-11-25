import { ClaseFichaDto } from './ficha-vuelo.dto';
import { HoraVueloDto } from './hora-vuelo.dto';

/** Un vuelo de la búsqueda (U3). Nunca hay vuelos agotados en el resultado. */
export class ResultadoBusquedaDto {
  codigo: number;
  tipo: string;
  origen: string;
  destino: string;
  salida: HoraVueloDto;
  llegada: HoraVueloDto;
  duracionMinutos: number;
  /** URL de la imagen mostrada: la propia, la de la ciudad destino o la genérica. */
  imagenUrl: string;
  /** Porcentaje de la mayor promoción vigente (P1, P2); `null` si no hay. */
  promocion: number | null;
  clases: { ECONOMICA: ClaseFichaDto; PRIMERA: ClaseFichaDto };
}

/** Respuesta de GET /api/vuelos. Una página fuera de rango trae `elementos: []`. */
export class PaginaBusquedaDto {
  elementos: ResultadoBusquedaDto[];
  total: number;
  pagina: number;
  tamano: number;
}
