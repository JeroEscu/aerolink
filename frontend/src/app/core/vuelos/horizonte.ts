import { hoyEnColombia } from '../formularios/validadores';

/**
 * Días hacia adelante en que se puede programar o buscar un vuelo. Copia de
 * `backend/src/vuelos/constantes-vuelos.ts`: mantener igual.
 */
export const HORIZONTE_MAXIMO_DIAS = 365;

export interface RangoFechasVuelo {
  min: Date;
  max: Date;
}

/** Primer y último día elegibles: hoy en Colombia y hoy + 365 días (fechas locales a medianoche). */
export function rangoFechasVuelo(ahora: Date = new Date()): RangoFechasVuelo {
  const min = hoyEnColombia(ahora);
  const max = new Date(min.getFullYear(), min.getMonth(), min.getDate() + HORIZONTE_MAXIMO_DIAS);
  return { min, max };
}

/** `dd/mm/aaaa` de una fecha local. */
export function textoFecha(fecha: Date): string {
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(fecha.getDate())}/${dos(fecha.getMonth() + 1)}/${fecha.getFullYear()}`;
}

/** Mensaje cuando la fecha cae fuera del rango elegible. */
export function mensajeFueraDeRango(max: Date): string {
  return `Elige una fecha entre hoy y el ${textoFecha(max)}.`;
}
