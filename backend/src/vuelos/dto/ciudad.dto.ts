/** Ciudad del catálogo público. No incluye coordenadas: solo las usa el backend. */
export class CiudadDto {
  id: string;
  nombre: string;
  codigoPais: string;
  zonaHoraria: string;
  habilitadaInternacional: boolean;
}
