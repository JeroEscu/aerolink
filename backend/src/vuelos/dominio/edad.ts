import { hoyEnColombia } from '../../common/validaciones/fecha-nacimiento';

/**
 * Años cumplidos a la fecha de hoy en Colombia (H9, R12) de una fecha
 * `AAAA-MM-DD`. Quien cumple años hoy ya los cumplió.
 */
export function edadEnColombia(
  fechaNacimiento: string,
  ahora: Date = new Date(),
): number {
  const [anio, mes, dia] = fechaNacimiento.split('-').map(Number);
  const [anioHoy, mesHoy, diaHoy] = hoyEnColombia(ahora).split('-').map(Number);
  const cumplio = mesHoy > mes || (mesHoy === mes && diaHoy >= dia);
  return anioHoy - anio - (cumplio ? 0 : 1);
}
