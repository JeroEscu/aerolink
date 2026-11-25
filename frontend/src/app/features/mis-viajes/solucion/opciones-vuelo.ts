import {
  AccionCandidato,
  CandidatoSolucionVuelo,
  ViajeroSolucion,
} from '../../../core/modelos/fuerza-mayor';
import { ClaseVuelo } from '../../../core/modelos/vuelo';

const NOMBRE_CLASE: Record<ClaseVuelo, string> = { ECONOMICA: 'económica', PRIMERA: 'primera' };
const CLASES: ClaseVuelo[] = ['ECONOMICA', 'PRIMERA'];

/** Un vuelo nuevo que se ofrece a uno o varios viajeros (los de un menor comparten la lista). */
export interface OpcionVuelo {
  candidato: CandidatoSolucionVuelo;
  /** Sin cupos en alguna de las clases de los viajeros: la opción va deshabilitada */
  sinCupo: boolean;
  /** «38 libres en primera» o «Sin cupos en primera» */
  detalle: string;
}

function detalleCupos(c: CandidatoSolucionVuelo, clases: ClaseVuelo[]): string {
  const sin = clases.filter((k) => c.cupos[k] <= 0);
  if (sin.length > 0) {
    return `Sin cupos en ${sin.map((k) => NOMBRE_CLASE[k]).join(' y ')}`;
  }
  return clases
    .map((k) => `${c.cupos[k]} ${c.cupos[k] === 1 ? 'libre' : 'libres'} en ${NOMBRE_CLASE[k]}`)
    .join(' · ');
}

/**
 * Vuelos nuevos de la acción elegida para unos viajeros (V10). Los que incumplen RF-20 o J4 para
 * alguno de ellos (`vuelosNoDisponibles`) no se ofrecen; los que no tienen cupo en la clase de
 * alguno se ofrecen deshabilitados, con su razón (clarificación 8c).
 */
export function opcionesDeVuelo(
  candidatos: CandidatoSolucionVuelo[],
  accion: AccionCandidato,
  viajeros: ViajeroSolucion[],
): OpcionVuelo[] {
  const clases = CLASES.filter((k) => viajeros.some((v) => v.clase === k));
  return candidatos
    .filter((c) => c.accion === accion)
    .filter((c) => !viajeros.some((v) => v.vuelosNoDisponibles.includes(c.codigo)))
    .map((candidato) => ({
      candidato,
      sinCupo: clases.some((k) => candidato.cupos[k] <= 0),
      detalle: detalleCupos(candidato, clases),
    }));
}

/** «Faltan 3 viajeros» o «Falta 1 viajero»; nulo si no falta nadie. */
export function textoFaltan(n: number): string | null {
  if (n <= 0) {
    return null;
  }
  return n === 1 ? 'Falta 1 viajero' : `Faltan ${n} viajeros`;
}
