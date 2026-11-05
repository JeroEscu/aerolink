import { HoraVueloDto } from './hora-vuelo.dto';

export class ClaseFichaDto {
  /** Costo base. */
  costo: number;
  /** Precio final con la promoción vigente (igual al costo si no hay). */
  precio: number;
  cupos: number;
}

/** Respuesta de GET /api/vuelos/:codigo (CU-16, U10). */
export class FichaVueloDto {
  codigo: number;
  /** Estado efectivo (V4). */
  estado: string;
  tipo: string;
  origen: string;
  destino: string;
  salida: HoraVueloDto;
  llegada: HoraVueloDto;
  duracionMinutos: number;
  imagenUrl: string;
  /** PROGRAMADO y fuera del cierre de U2: el único caso con acción de compra. */
  visible: boolean;
  /** PROGRAMADO con las dos clases sin cupos. */
  agotado: boolean;
  /** Porcentaje de la mayor promoción vigente; `null` si no hay y en CANCELADO y REALIZADO. */
  promocion: number | null;
  /** `null` en CANCELADO y REALIZADO: no se envían costos ni cupos. */
  clases: { ECONOMICA: ClaseFichaDto; PRIMERA: ClaseFichaDto } | null;
}
