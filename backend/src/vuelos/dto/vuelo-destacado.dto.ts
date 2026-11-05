import { HoraVueloDto } from './hora-vuelo.dto';

/** Tarjeta del inicio público (GET /api/vuelos/destacados). */
export class VueloDestacadoDto {
  codigo: number;
  tipo: string;
  origen: string;
  destino: string;
  salida: HoraVueloDto;
  /** Costo base de económica. */
  costoEconomica: number;
  /** Porcentaje de la mayor promoción vigente (P1, P2); `null` si no hay. */
  promocion: number | null;
  /** Precio final de económica con la promoción (igual al costo si no hay). */
  precioEconomica: number;
  /** Las dos clases sin cupos (U2). */
  agotado: boolean;
  /** URL de la imagen o de la ilustración por defecto. */
  imagenUrl: string;
}
