import { HoraVueloDto } from './hora-vuelo.dto';

/** Tarjeta del inicio público (GET /api/vuelos/destacados). */
export class VueloDestacadoDto {
  codigo: number;
  tipo: string;
  origen: string;
  destino: string;
  salida: HoraVueloDto;
  /** Costo base de económica (el precio con promoción llega en la 009). */
  costoEconomica: number;
  /** Las dos clases sin cupos (U2). */
  agotado: boolean;
  /** URL de la imagen o de la ilustración por defecto. */
  imagenUrl: string;
}
