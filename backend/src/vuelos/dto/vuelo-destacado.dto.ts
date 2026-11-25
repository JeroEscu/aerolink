import { HoraVueloDto } from './hora-vuelo.dto';

/** Tarjeta del inicio público (GET /api/vuelos/destacados). */
export class VueloDestacadoDto {
  codigo: number;
  tipo: string;
  origen: string;
  destino: string;
  salida: HoraVueloDto;
  /** Costo base «desde»: el de económica si tiene cupo y, si no, el de primera. */
  costoDesde: number;
  /** Porcentaje de la mayor promoción vigente (P1, P2); `null` si no hay. */
  promocion: number | null;
  /** Precio final «desde» con la promoción (igual al costo si no hay), de la misma clase que `costoDesde`. */
  precioDesde: number;
  /** URL de la imagen mostrada: la propia, la de la ciudad destino o la genérica. */
  imagenUrl: string;
}
