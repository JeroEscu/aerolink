import { DateTime } from 'luxon';
import { hoyEnColombia } from '../../common/validaciones/fecha-nacimiento';
import {
  limiteHorizonte,
  MENSAJE_FECHA_FUERA_DE_HORIZONTE,
} from '../../vuelos/dominio/horizonte';
import { normalizarTexto } from './normalizar';

export const MENSAJE_FECHA_NO_ENTENDIDA =
  'No entendí la fecha. Escríbela como 12/12/2026, «hoy» o «mañana», o elige «Omitir fecha».';
export const MENSAJE_FECHA_PASADA =
  'Esa fecha ya pasó. Escribe otra o elige «Omitir fecha».';

/** `FORMATO`: no es una fecha (o no existe); `PASADA` y `HORIZONTE`: es una fecha, pero no sirve. */
export type MotivoFechaInvalida = 'FORMATO' | 'PASADA' | 'HORIZONTE';

export type ResultadoFecha =
  { fecha: string } | { error: string; motivo: MotivoFechaInvalida };

const FORMATO = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/;

/**
 * Lee la fecha que escribe el usuario en la búsqueda guiada (8.5): `d/m/aaaa`
 * o `d-m-aaaa` (1 o 2 dígitos en día y mes), «hoy» y «mañana», según la fecha
 * de Colombia. Devuelve `AAAA-MM-DD` si está entre hoy y el horizonte de 365
 * días (U13), o el mensaje que se le responde.
 */
export function leerFecha(
  texto: string,
  ahora: Date = new Date(),
): ResultadoFecha {
  const t = normalizarTexto(texto);
  const hoy = hoyEnColombia(ahora);
  let iso: string;

  if (t === 'hoy') {
    iso = hoy;
  } else if (t === 'manana') {
    iso = DateTime.fromISO(hoy, { zone: 'utc' })
      .plus({ days: 1 })
      .toISODate() as string;
  } else {
    const m = FORMATO.exec(t);
    const fecha = m
      ? DateTime.fromObject(
          { day: Number(m[1]), month: Number(m[2]), year: Number(m[3]) },
          { zone: 'utc' },
        )
      : null;
    if (!fecha?.isValid) {
      return { error: MENSAJE_FECHA_NO_ENTENDIDA, motivo: 'FORMATO' };
    }
    iso = fecha.toISODate();
  }

  if (iso < hoy) {
    return { error: MENSAJE_FECHA_PASADA, motivo: 'PASADA' };
  }
  if (iso > limiteHorizonte(ahora)) {
    return { error: MENSAJE_FECHA_FUERA_DE_HORIZONTE, motivo: 'HORIZONTE' };
  }
  return { fecha: iso };
}
