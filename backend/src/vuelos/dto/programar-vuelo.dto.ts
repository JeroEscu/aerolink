import { Allow } from 'class-validator';

/**
 * Cuerpo (multipart/form-data) de POST /api/admin/vuelos; el archivo `imagen`
 * llega aparte. Todos los campos son texto.
 *
 * Las reglas no se validan aquí sino en `ProgramacionService.programar`: HU09-V3
 * pide mostrar todos los errores a la vez, incluidos los que cruzan campos
 * (ruta, anticipación, primera >= económica) y la imagen, y la validación del
 * DTO detendría la petición antes de llegar a esas reglas. `@Allow()` solo
 * declara el campo para que la lista blanca global lo admita.
 */
export class ProgramarVueloDto {
  /** `NACIONAL` o `INTERNACIONAL` (V13). */
  @Allow()
  tipo?: string;

  @Allow()
  idOrigen?: string;

  @Allow()
  idDestino?: string;

  /** `AAAA-MM-DD` en el calendario del origen. */
  @Allow()
  fecha?: string;

  /** `HH:mm` en la hora del origen. */
  @Allow()
  hora?: string;

  /** Dígitos, sin separadores (DAT-3). */
  @Allow()
  costoEconomica?: string;

  @Allow()
  costoPrimera?: string;
}
