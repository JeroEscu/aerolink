import { HoraVuelo, TipoVuelo } from './vuelo';

export type TipoNoticia = 'VUELO' | 'PROMOCION' | 'CANCELACION';

/** Precio de económica de una noticia con la mejor promoción vigente. */
export interface PrecioNoticia {
  /** Dígitos: costo de la clase económica */
  costo: string;
  /** Dígitos: precio final redondeado al peso; igual al costo sin promoción */
  precioFinal: string;
  /** null = sin promoción («Desde») */
  porcentaje: number | null;
}

/** Elemento de `GET /api/noticias` (público). */
export interface Noticia {
  id: string;
  tipo: TipoNoticia;
  /** Título visible, con la ruta: «Nuevo vuelo Pereira → Cartagena», «Promoción Bogotá → Miami», «Vuelo Origen → Destino cancelado» */
  titulo: string;
  codigoVuelo: number;
  tipoVuelo: TipoVuelo;
  origen: string;
  destino: string;
  /** Salida en la hora del origen con su zona */
  salida: HoraVuelo;
  /** dd/MM/aaaa HH:mm en hora de Colombia */
  fechaPublicacion: string;
  imagenUrl: string;
  /** null en CANCELACION */
  precio: PrecioNoticia | null;
  /** Solo CANCELACION; null en las demás o si el contenido no trae motivo */
  motivo: string | null;
}

export interface PaginaNoticias {
  elementos: Noticia[];
  total: number;
  pagina: number;
  tamano: number;
}
