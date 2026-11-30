import { Clase } from '../../common/enums/clase.enum';
import { HoraVueloDto } from '../../vuelos/dto/hora-vuelo.dto';

/**
 * Un vuelo recomendado (RV19: sin puntaje ni motivo). Misma forma que
 * `VueloDestacadoDto` más la clase del «desde».
 */
export class VueloRecomendadoDto {
  codigo: number;
  tipo: string;
  origen: string;
  destino: string;
  salida: HoraVueloDto;
  /** Clase del «desde»: económica si tiene cupo y, si no, primera (D6). */
  claseDesde: Clase;
  /** Costo base de esa clase. */
  costoDesde: number;
  /** Porcentaje de la mayor promoción vigente; `null` si no hay. */
  promocion: number | null;
  /** Precio final de esa clase con la promoción (igual al costo si no hay). */
  precioDesde: number;
  /** URL de la imagen: la propia, la de la ciudad destino o la genérica. */
  imagenUrl: string;
}
