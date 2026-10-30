import { HoraVueloDto } from './hora-vuelo.dto';

/** Cupos libres por clase. */
export class CuposDto {
  PRIMERA: number;
  ECONOMICA: number;
}

/** Fila de la lista del administrador (U7). */
export class FilaVueloDto {
  codigo: number;
  origen: string;
  destino: string;
  tipo: string;
  salida: HoraVueloDto;
  /** Estado efectivo (V4): un PROGRAMADO con salida pasada sale como REALIZADO. */
  estado: string;
  costoEconomica: number;
  costoPrimera: number;
  /** Puerta o `null` si no tiene. */
  puerta: string | null;
  /** `null` si el vuelo no está PROGRAMADO. */
  cupos: CuposDto | null;
  /** Mayor porcentaje de las promociones activas, o `null`. */
  promocion: number | null;
}

/** Página de vuelos. Una página fuera de rango trae `elementos: []`. */
export class PaginaVuelosDto {
  elementos: FilaVueloDto[];
  total: number;
  pagina: number;
  tamano: number;
}
