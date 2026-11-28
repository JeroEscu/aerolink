import { Clase } from '../../common/enums/clase.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';

/**
 * Estado de una silla para quien la mira (SL3, RV4), calculado al leer: `TUYA` es
 * la del tiquete; `NO_DISPONIBLE`, la de otra clase (SL2); `OCUPADA`, la que
 * tiene otro tiquete (también del mismo grupo); `DISPONIBLE`, el resto.
 */
export type EstadoSillaMapa =
  'DISPONIBLE' | 'OCUPADA' | 'TUYA' | 'NO_DISPONIBLE';

/** Una silla («14C»), un hueco sin silla o un pasillo. Nunca expone números internos. */
export type ElementoMapaDto =
  | { tipo: 'SILLA'; etiqueta: string; estado: EstadoSillaMapa }
  | { tipo: 'HUECO' }
  | { tipo: 'PASILLO' };

export class FilaMapaDto {
  fila: number;
  elementos: ElementoMapaDto[];
}

/** Respuesta de GET /api/check-in/tiquetes/:idTiquete/mapa. */
export class MapaSillasDto {
  tipoVuelo: TipoVuelo;
  /** Clase del tiquete. */
  clase: Clase;
  /** Etiqueta de la silla actual del tiquete. */
  sillaActual: string;
  cambioSillaUsado: boolean;
  filas: FilaMapaDto[];
}
