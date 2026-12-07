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
    const fecha = m && fechaIso(Number(m[1]), Number(m[2]), Number(m[3]));
    if (!fecha) {
      return { error: MENSAJE_FECHA_NO_ENTENDIDA, motivo: 'FORMATO' };
    }
    iso = fecha;
  }

  return validarFecha(iso, ahora);
}

/**
 * Dice si una fecha `AAAA-MM-DD` sirve: no ha pasado y no pasa del horizonte
 * de 365 días. Si no, devuelve el mensaje que se le responde.
 */
export function validarFecha(
  iso: string,
  ahora: Date = new Date(),
): ResultadoFecha {
  if (iso < hoyEnColombia(ahora)) {
    return { error: MENSAJE_FECHA_PASADA, motivo: 'PASADA' };
  }
  if (iso > limiteHorizonte(ahora)) {
    return { error: MENSAJE_FECHA_FUERA_DE_HORIZONTE, motivo: 'HORIZONTE' };
  }
  return { fecha: iso };
}

/** `AAAA-MM-DD` de un día, mes y año, o `undefined` si esa fecha no existe. */
export function fechaIso(
  dia: number,
  mes: number,
  anio: number,
): string | undefined {
  const fecha = DateTime.fromObject(
    { day: dia, month: mes, year: anio },
    { zone: 'utc' },
  );
  return fecha.isValid ? fecha.toISODate() : undefined;
}

/**
 * Día y mes sin año: este año, o el siguiente si ya pasó (por eso «5 de
 * diciembre» dicho el 10/12/2026 es el 05/12/2027). `undefined` si no existe.
 */
export function fechaConAnioImplicito(
  dia: number,
  mes: number,
  ahora: Date = new Date(),
): string | undefined {
  const hoy = hoyEnColombia(ahora);
  const anio = Number(hoy.slice(0, 4));
  const esteAnio = fechaIso(dia, mes, anio);
  if (esteAnio && esteAnio >= hoy) {
    return esteAnio;
  }
  return fechaIso(dia, mes, anio + 1);
}
