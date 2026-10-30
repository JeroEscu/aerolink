import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import {
  ANTICIPACION_MINIMA_HORAS,
  HORIZONTE_MAXIMO_DIAS,
  VENTANA_ENTRE_VUELOS_MINUTOS,
} from '../constantes-vuelos';

const MS_HORA = 60 * 60 * 1000;
const MS_DIA = 24 * MS_HORA;

/** Mensaje de la salida fuera de la ventana permitida (V2); los números salen de las constantes. */
export function mensajeAnticipacion(): string {
  return `La salida debe ser al menos ${ANTICIPACION_MINIMA_HORAS.NACIONAL} horas después de ahora (${ANTICIPACION_MINIMA_HORAS.INTERNACIONAL} horas si el vuelo es internacional) y como máximo ${HORIZONTE_MAXIMO_DIAS} días.`;
}

/**
 * Valida la anticipación de la salida (V2): al menos 3 h (6 h en internacionales)
 * y como máximo 365 días, ambos límites incluidos. Devuelve el mensaje de error
 * o `null` si la salida es válida.
 */
export function validarAnticipacion(
  salida: Date,
  tipo: TipoVuelo,
  ahora: Date = new Date(),
): string | null {
  const diferencia = salida.getTime() - ahora.getTime();
  if (
    diferencia < ANTICIPACION_MINIMA_HORAS[tipo] * MS_HORA ||
    diferencia > HORIZONTE_MAXIMO_DIAS * MS_DIA
  ) {
    return mensajeAnticipacion();
  }
  return null;
}

/** Dos salidas de la misma ruta chocan si están a menos de 30 minutos (V2). */
export function huboChoque(salidaA: Date, salidaB: Date): boolean {
  return (
    Math.abs(salidaA.getTime() - salidaB.getTime()) <
    VENTANA_ENTRE_VUELOS_MINUTOS * 60_000
  );
}
