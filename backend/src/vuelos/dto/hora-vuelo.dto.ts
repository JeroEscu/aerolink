/** Hora de un vuelo ya formateada en la zona de su ciudad (M2). Igual a `HoraVuelo` del dominio. */
export class HoraVueloDto {
  /** Instante en UTC, ISO 8601. */
  instante: string;
  /** `dd/MM/aaaa`. */
  fecha: string;
  /** `HH:mm`. */
  hora: string;
  ciudad: string;
  /** `UTC-5`, `UTC+1`, `UTC+0`. */
  zona: string;
}
