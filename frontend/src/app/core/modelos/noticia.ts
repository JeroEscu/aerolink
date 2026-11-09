export type TipoNoticia = 'VUELO' | 'PROMOCION' | 'CANCELACION';

/** Elemento de `GET /api/noticias` (público). */
export interface Noticia {
  id: string;
  tipo: TipoNoticia;
  titulo: string;
  /** Con saltos de línea; la salida con zona ya viene dentro del texto */
  contenido: string;
  /** dd/MM/aaaa HH:mm en hora de Colombia */
  fechaPublicacion: string;
  codigoVuelo: number;
  imagenUrl: string;
  /** Porcentaje de descuento de una noticia PROMOCION; null en VUELO y CANCELACION */
  porcentaje: number | null;
}

export interface PaginaNoticias {
  elementos: Noticia[];
  total: number;
  pagina: number;
  tamano: number;
}
