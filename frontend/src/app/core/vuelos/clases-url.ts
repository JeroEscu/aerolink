import { ClaseVuelo } from '../modelos/vuelo';
import { ParametrosUrl } from './criterios-url';

/** Las clases elegidas en el resumen del viaje (`claseIda`, `claseVuelta`); `null` si no vienen. */
export interface ClasesUrl {
  claseIda: ClaseVuelo | null;
  claseVuelta: ClaseVuelo | null;
}

function clase(valor: string | null): ClaseVuelo | null {
  return valor === 'ECONOMICA' || valor === 'PRIMERA' ? valor : null;
}

/** Lee `claseIda` y `claseVuelta` de la URL; un valor que no es una clase se descarta. */
export function clasesDeUrl(params: ParametrosUrl): ClasesUrl {
  return { claseIda: clase(params.get('claseIda')), claseVuelta: clase(params.get('claseVuelta')) };
}

/** Parámetros de la URL para las clases presentes (sin valores por defecto). */
export function parametrosDeClases(c: ClasesUrl): Record<string, string> {
  const salida: Record<string, string> = {};
  if (c.claseIda !== null) {
    salida['claseIda'] = c.claseIda;
  }
  if (c.claseVuelta !== null) {
    salida['claseVuelta'] = c.claseVuelta;
  }
  return salida;
}
