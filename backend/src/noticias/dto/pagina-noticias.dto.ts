import { TipoNoticia } from '../../common/enums/tipo-noticia.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { HoraVuelo } from '../../vuelos/dominio/hora-vuelo';

/** Precio de económica de la tarjeta (P1, P3). */
export class PrecioNoticiaDto {
  /** Dígitos: `costo_economica`. */
  costo: string;
  /** Dígitos, redondeado al peso; igual a `costo` sin promoción. */
  precioFinal: string;
  /** Mejor promoción vigente del vuelo; `null` = sin promoción. */
  porcentaje: number | null;
}

/** Noticia vigente de GET /api/noticias. */
export class NoticiaDto {
  id: string;
  tipo: TipoNoticia;
  /** «Nuevo vuelo Pereira → Cartagena», «Promoción Bogotá → Miami», «Vuelo 1040 cancelado por fuerza mayor». */
  titulo: string;
  codigoVuelo: number;
  tipoVuelo: TipoVuelo;
  origen: string;
  destino: string;
  /** Salida en la hora del origen con su zona (M2). */
  salida: HoraVuelo;
  /** Hora de Colombia, `dd/MM/aaaa HH:mm` (DAT-2). */
  fechaPublicacion: string;
  /** Imagen mostrada del vuelo: la propia, la de la ciudad destino o la genérica. */
  imagenUrl: string;
  /** Económica con la mejor promoción vigente; `null` en CANCELACION. */
  precio: PrecioNoticiaDto | null;
  /** Solo CANCELACION (RV3); `null` en las demás o si el contenido no trae motivo. */
  motivo: string | null;
}

/** Página de noticias. Una página fuera de rango trae `elementos: []`. */
export class PaginaNoticiasDto {
  elementos: NoticiaDto[];
  total: number;
  pagina: number;
  tamano: number;
}
