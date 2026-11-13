import { DateTime } from 'luxon';
import { hoyEnColombia } from '../../common/validaciones/fecha-nacimiento';
import { HORIZONTE_MAXIMO_DIAS } from '../constantes-vuelos';

export const MENSAJE_FECHA_FUERA_DE_HORIZONTE = `La fecha debe estar entre hoy y dentro de ${HORIZONTE_MAXIMO_DIAS} días.`;

/**
 * Indica si una fecha AAAA-MM-DD está entre hoy (en Colombia) y hoy más
 * `HORIZONTE_MAXIMO_DIAS`, ambos incluidos.
 */
export function fechaEnHorizonte(
  iso: string,
  ahora: Date = new Date(),
): boolean {
  const hoy = hoyEnColombia(ahora);
  const limite = DateTime.fromISO(hoy, { zone: 'utc' })
    .plus({ days: HORIZONTE_MAXIMO_DIAS })
    .toISODate();
  return iso >= hoy && iso <= (limite as string);
}
