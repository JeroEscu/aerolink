import { DateTime } from 'luxon';

/** Hora de un vuelo ya formateada para mostrarla (M2, DAT-2). Solo la genera el backend. */
export interface HoraVuelo {
  /** Instante en UTC, ISO 8601. */
  instante: string;
  /** `dd/MM/aaaa` en la zona de la ciudad. */
  fecha: string;
  /** `HH:mm` en la zona de la ciudad. */
  hora: string;
  ciudad: string;
  /** `UTC-5`, `UTC+1`, `UTC+0`. */
  zona: string;
}

const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** `UTC` + signo + horas (y minutos si la zona no es de horas enteras). */
export function etiquetaZona(dt: DateTime): string {
  const minutos = dt.offset;
  const signo = minutos < 0 ? '-' : '+';
  const abs = Math.abs(minutos);
  const horas = Math.floor(abs / 60);
  const resto = abs % 60;
  return `UTC${signo}${horas}${resto ? `:${String(resto).padStart(2, '0')}` : ''}`;
}

/** Etiqueta de zona de una zona IANA en un instante dado (cambia con el horario de verano). */
export function etiquetaZonaEn(instante: Date, zona: string): string {
  return etiquetaZona(DateTime.fromJSDate(instante, { zone: zona }));
}

/**
 * Convierte fecha (`AAAA-MM-DD`) y hora (`HH:mm`) locales de la zona IANA en un
 * instante. Devuelve `null` si el texto no es una fecha y hora reales o si la
 * hora local no existe (salto de horario de verano). Una hora repetida toma la
 * primera (M2).
 */
export function aInstante(
  fecha: string,
  hora: string,
  zona: string,
): Date | null {
  const f = FECHA.exec(fecha);
  const h = HORA.exec(hora);
  if (!f || !h) {
    return null;
  }
  const pedido = {
    year: Number(f[1]),
    month: Number(f[2]),
    day: Number(f[3]),
    hour: Number(h[1]),
    minute: Number(h[2]),
  };
  const dt = DateTime.fromObject(pedido, { zone: zona });
  if (
    !dt.isValid ||
    dt.year !== pedido.year ||
    dt.month !== pedido.month ||
    dt.day !== pedido.day ||
    dt.hour !== pedido.hour ||
    dt.minute !== pedido.minute
  ) {
    return null;
  }
  const candidatos = [dt, ...dt.getPossibleOffsets()].map((c) => c.toMillis());
  return new Date(Math.min(...candidatos));
}

/** Formatea un instante en la zona de una ciudad. */
export function horaVuelo(
  instante: Date,
  zona: string,
  ciudad: string,
): HoraVuelo {
  const dt = DateTime.fromJSDate(instante, { zone: zona });
  return {
    instante: instante.toISOString(),
    fecha: dt.toFormat('dd/MM/yyyy'),
    hora: dt.toFormat('HH:mm'),
    ciudad,
    zona: etiquetaZona(dt),
  };
}

/** Día calendario `AAAA-MM-DD` de hoy en una zona (para el cálculo con solo origen). */
export function hoyEnZona(zona: string, ahora: Date = new Date()): string {
  return DateTime.fromJSDate(ahora, { zone: zona }).toFormat('yyyy-MM-dd');
}

const ZONA_COLOMBIA = 'America/Bogota';

/** Fecha y hora de un instante en hora de Colombia, `dd/MM/aaaa HH:mm` (DAT-2). */
export function fechaHoraColombia(instante: Date): string {
  return DateTime.fromJSDate(instante, { zone: ZONA_COLOMBIA }).toFormat(
    'dd/MM/yyyy HH:mm',
  );
}
