import { Allow } from 'class-validator';

/**
 * Cuerpo (multipart/form-data) de PATCH /api/admin/vuelos/:codigo; el archivo
 * `imagen` llega aparte. Todos los campos son texto y se validan en
 * `EdicionVueloService.editar` para informar todos los errores a la vez
 * (HU10-V6). `@Allow()` solo los declara para la lista blanca global: `tipo`,
 * `idOrigen` o `idDestino` se rechazan con 400.
 */
export class EditarVueloDto {
  /** Versión que el administrador cargó (V7). */
  @Allow()
  version?: string;

  /** `AAAA-MM-DD` en el calendario del origen; va junto con `hora`. */
  @Allow()
  fecha?: string;

  /** `HH:mm` en la hora del origen. */
  @Allow()
  hora?: string;

  @Allow()
  costoEconomica?: string;

  @Allow()
  costoPrimera?: string;

  /** Se pasa a mayúsculas; vacía = sin puerta. */
  @Allow()
  puerta?: string;

  /** `"true"` para volver a la ilustración por defecto (P8). */
  @Allow()
  quitarImagen?: string;
}
