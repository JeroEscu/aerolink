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
  puerta: string | null;
  /** URL de la imagen o de la ilustración por defecto. */
  imagenUrl: string;
  tieneImagen: boolean;
  version: number;
  /** `DATOS`, `PUERTA` o `LECTURA`. */
  modo: string;
}
