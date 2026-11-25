/** Noticia vigente de GET /api/noticias. */
export class NoticiaDto {
  id: string;
  tipo: string;
  titulo: string;
  /** Texto con saltos de línea; la última línea de una noticia VUELO es «Desde $X». */
  contenido: string;
  /** Hora de Colombia, `dd/MM/aaaa HH:mm` (DAT-2). */
  fechaPublicacion: string;
  codigoVuelo: number;
  /** Imagen mostrada del vuelo: la propia, la de la ciudad destino o la genérica. */
  imagenUrl: string;
  /** Porcentaje de descuento de una noticia PROMOCION; `null` en VUELO y CANCELACION. */
  porcentaje: number | null;
}

/** Página de noticias. Una página fuera de rango trae `elementos: []`. */
export class PaginaNoticiasDto {
  elementos: NoticiaDto[];
  total: number;
  pagina: number;
  tamano: number;
}
