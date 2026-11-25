/** Ciudad del catálogo público. No incluye coordenadas: solo las usa el backend. */
export class CiudadDto {
  id: string;
  nombre: string;
  codigoPais: string;
  zonaHoraria: string;
  habilitadaInternacional: boolean;
  /** Imagen predeterminada de la ciudad o, si no tiene, la genérica. */
  imagenUrl: string;
}

export class ImagenGenericaDto {
  imagenUrl: string;
}
