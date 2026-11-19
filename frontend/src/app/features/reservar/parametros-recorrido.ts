import { ParametrosUrl } from '../../core/vuelos/criterios-url';
import { ClaseVuelo } from '../../core/modelos/vuelo';
import { VueloPedido } from '../../core/modelos/reserva';
import { RUTA_BUSCAR_VUELOS } from '../../core/rutas';

/** El viaje que se está reservando: lo que viaja en la URL de las tres pantallas del recorrido. */
export interface PedidoRecorrido {
  /** 1 a 5 */
  pasajeros: number;
  /** `[0]` es la ida y `[1]`, el regreso */
  vuelos: VueloPedido[];
  /** URL del resumen del viaje, a la que vuelve «Volver al resumen» (siempre empieza por `/vuelos`) */
  volver: string;
}

const CLASES: ClaseVuelo[] = ['ECONOMICA', 'PRIMERA'];

function claseDe(valor: string | null): ClaseVuelo | null {
  return CLASES.includes(valor as ClaseVuelo) ? (valor as ClaseVuelo) : null;
}

function codigoDe(valor: string | null): number | null {
  return valor !== null && /^\d{1,9}$/.test(valor) && Number(valor) >= 1 ? Number(valor) : null;
}

/** `volver` solo se acepta si es una ruta interna de `/vuelos`: nunca una URL de otro sitio. */
export function volverValido(volver: string | null): string {
  return volver !== null && /^\/vuelos(?:[/?#]|$)/.test(volver) ? volver : RUTA_BUSCAR_VUELOS;
}

/**
 * Parámetros de la URL de viajeros y del paso final: `ida`, `claseIda`, `vuelta`, `claseVuelta`,
 * `pasajeros` y `volver` (plan §9, tabla de rutas).
 */
export function parametrosRecorrido(p: PedidoRecorrido): Record<string, string> {
  const [ida, vuelta] = p.vuelos;
  const salida: Record<string, string> = {
    ida: String(ida.codigo),
    claseIda: ida.clase,
  };
  if (vuelta !== undefined) {
    salida['vuelta'] = String(vuelta.codigo);
    salida['claseVuelta'] = vuelta.clase;
  }
  salida['pasajeros'] = String(p.pasajeros);
  salida['volver'] = p.volver;
  return salida;
}

/**
 * El viaje a partir de la URL, o `null` si falta algo o es inválido (la pantalla manda entonces al
 * resumen). Con `vuelta` sin su clase, o al revés, también es inválido.
 */
export function pedidoDeUrl(params: ParametrosUrl): PedidoRecorrido | null {
  const ida = codigoDe(params.get('ida'));
  const claseIda = claseDe(params.get('claseIda'));
  const pasajerosTexto = params.get('pasajeros');
  const pasajeros =
    pasajerosTexto !== null && /^[1-5]$/.test(pasajerosTexto) ? Number(pasajerosTexto) : null;
  if (ida === null || claseIda === null || pasajeros === null) {
    return null;
  }
  const vuelos: VueloPedido[] = [{ codigo: ida, clase: claseIda }];
  const vuelta = codigoDe(params.get('vuelta'));
  const claseVuelta = claseDe(params.get('claseVuelta'));
  if (params.get('vuelta') !== null || params.get('claseVuelta') !== null) {
    if (vuelta === null || claseVuelta === null || vuelta === ida) {
      return null;
    }
    vuelos.push({ codigo: vuelta, clase: claseVuelta });
  }
  return { pasajeros, vuelos, volver: volverValido(params.get('volver')) };
}

/** ¿Los dos pedidos son el mismo viaje (vuelos, clases y pasajeros)? */
export function mismoViaje(a: PedidoRecorrido, b: PedidoRecorrido): boolean {
  return (
    a.pasajeros === b.pasajeros &&
    a.vuelos.length === b.vuelos.length &&
    a.vuelos.every((v, i) => v.codigo === b.vuelos[i].codigo && v.clase === b.vuelos[i].clase)
  );
}
