import { HoraVueloDto } from './hora-vuelo.dto';

/** Respuesta de GET /api/admin/vuelos/:codigo: datos de la pantalla de edición. */
export class VueloEdicionDto {
  codigo: number;
  /** Estado efectivo (V4). */
  estado: string;
  tipo: string;
  idOrigen: string;
  origen: string;
  idDestino: string;
  destino: string;
  /** `AAAA-MM-DD` en el calendario del origen. */
  fecha: string;
  /** `HH:mm` en la hora del origen. */
  hora: string;
  salida: HoraVueloDto;
  llegada: HoraVueloDto;
  duracionMinutos: number;
  costoEconomica: number;
  costoPrimera: number;
  /** URL de la imagen mostrada: la propia o la predeterminada del destino. */
  imagenUrl: string;
  /** Imagen predeterminada del destino (o la genérica), para «Usar la predeterminada». */
  imagenPredeterminadaUrl: string;
  tieneImagen: boolean;
  version: number;
  /** `DATOS`, `CON_VENTAS` o `LECTURA`. */
  modo: string;
}
