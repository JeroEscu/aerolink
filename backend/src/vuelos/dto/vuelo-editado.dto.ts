import { HoraVueloDto } from './hora-vuelo.dto';

/** Lo que muestra el resumen «antes / ahora» (HU10-V5). */
export class DatosEdicionDto {
  salida: HoraVueloDto;
  llegada: HoraVueloDto;
  costoEconomica: number;
  costoPrimera: number;
  puerta: string | null;
  imagenUrl: string;
}

/** Respuesta 200 de PATCH /api/admin/vuelos/:codigo. */
export class VueloEditadoDto {
  codigo: number;
  origen: string;
  destino: string;
  /** Versión resultante; sin cambios, la misma que se envió. */
  version: number;
  duracionMinutos: number;
  antes: DatosEdicionDto;
  ahora: DatosEdicionDto;
  /** Verdadero si se envió una imagen válida pero el almacenamiento falló. */
  imagenOmitida: boolean;
}
