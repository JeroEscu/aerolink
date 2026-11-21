import { Clase } from '../../common/enums/clase.enum';
import { MAX_TIQUETES_POR_CLIENTE_Y_VUELO } from '../../vuelos/constantes-vuelos';
import { tiquetesDisponiblesParaComprar } from './reglas-reserva';

/** Reglas puras del carrito (K1, N8). Sin base de datos ni reloj propio. */

/** Máximo de vuelos (ítems) en el carrito (K1). */
export const MAX_ITEMS_CARRITO = 10;

export type MotivoMarca = 'CUPO_INSUFICIENTE' | 'LIMITE_TIQUETES';

const NOMBRE_CLASE: Record<Clase, string> = {
  [Clase.ECONOMICA]: 'Económica',
  [Clase.PRIMERA]: 'Primera',
};

/** Los ítems actuales más los que se agregan caben en el carrito (K1). */
export function cabenEnCarrito(actuales: number, nuevos: number): boolean {
  return actuales + nuevos <= MAX_ITEMS_CARRITO;
}

/**
 * Por qué un ítem no se puede seleccionar (N8, `HU17-V3`), o `null` si se puede:
 * faltan cupos en su clase o, con los tiquetes ya comprados en ese vuelo, sus
 * pasajeros superan el límite. El cupo se revisa primero.
 */
export function marcaItem(
  cupos: Record<Clase, number>,
  clase: Clase,
  pasajeros: number,
  pagados: number,
): { motivo: MotivoMarca; mensaje: string } | null {
  if (cupos[clase] < pasajeros) {
    return {
      motivo: 'CUPO_INSUFICIENTE',
      mensaje: `No hay cupos suficientes. En ${NOMBRE_CLASE[clase]} solo quedan ${cupos[clase]} ${cupos[clase] === 1 ? 'cupo' : 'cupos'} y pides ${pasajeros}. Baja los pasajeros o cambia de clase para poder seleccionarlo.`,
    };
  }
  const quedan = tiquetesDisponiblesParaComprar(pagados);
  if (pasajeros > quedan) {
    return {
      motivo: 'LIMITE_TIQUETES',
      mensaje:
        quedan === 0
          ? `Superas el límite de ${MAX_TIQUETES_POR_CLIENTE_Y_VUELO} tiquetes. Ya tienes ${pagados} ${pagados === 1 ? 'tiquete' : 'tiquetes'} en este vuelo y el máximo es de ${MAX_TIQUETES_POR_CLIENTE_Y_VUELO}. No puedes comprar más en este vuelo; quítalo del carrito.`
          : `Superas el límite de ${MAX_TIQUETES_POR_CLIENTE_Y_VUELO} tiquetes. Ya tienes ${pagados} ${pagados === 1 ? 'tiquete' : 'tiquetes'} en este vuelo y el máximo es de ${MAX_TIQUETES_POR_CLIENTE_Y_VUELO}. Con ${pasajeros} pasajeros más superas el límite; baja a ${quedan} para poder seleccionarlo.`,
    };
  }
  return null;
}

/**
 * Mensaje del 409 `LIMITE_TIQUETES` por tiquetes ya comprados (J3): «agregar»
 * al agregar al carrito y «comprar» al pagar.
 */
export function mensajeLimiteComprados(
  codigo: number,
  comprados: number,
  verbo: 'agregar' | 'comprar',
): string {
  const quedan = tiquetesDisponiblesParaComprar(comprados);
  if (quedan === 0) {
    return `No puedes comprar más tiquetes en el vuelo ${codigo}.`;
  }
  return `Superas el límite de ${MAX_TIQUETES_POR_CLIENTE_Y_VUELO} tiquetes. Ya tienes ${comprados} ${comprados === 1 ? 'tiquete comprado' : 'tiquetes comprados'} en el vuelo ${codigo}. Solo puedes ${verbo} ${quedan} más.`;
}
