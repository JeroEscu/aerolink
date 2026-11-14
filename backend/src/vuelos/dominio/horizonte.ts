import { DateTime } from 'luxon';
import { hoyEnColombia } from '../../common/validaciones/fecha-nacimiento';
import { HORIZONTE_MAXIMO_DIAS } from '../constantes-vuelos';

export const MENSAJE_FECHA_FUERA_DE_HORIZONTE = `La fecha debe estar entre hoy y dentro de ${HORIZONTE_MAXIMO_DIAS} días.`;

/** Último día permitido (hoy en Colombia + `HORIZONTE_MAXIMO_DIAS`), `AAAA-MM-DD`. */
export function limiteHorizonte(ahora: Date = new Date()): string {
  return DateTime.fromISO(hoyEnColombia(ahora), { zone: 'utc' })
    .plus({ days: HORIZONTE_MAXIMO_DIAS })
    .toISODate() as string;
}

/**
 * Indica si una fecha AAAA-MM-DD está entre hoy (en Colombia) y hoy más
 * `HORIZONTE_MAXIMO_DIAS`, ambos incluidos.
 */
export function fechaEnHorizonte(
  iso: string,
  ahora: Date = new Date(),
): boolean {
  return iso >= hoyEnColombia(ahora) && iso <= limiteHorizonte(ahora);
}
