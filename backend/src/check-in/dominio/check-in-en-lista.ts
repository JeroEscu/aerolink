import type { EstadoCheckinCompra } from './elegibilidad';

/** Estado del check-in de una compra en la pestaña Compras de «Mis viajes» (plan §6.8). */
export type EstadoCheckinEnLista =
  'DISPONIBLE' | 'NO_HABILITADO' | 'COMPLETO' | 'NO_APLICA';

/**
 * Traduce el estado de la regla única (CK2, CK5) al de «Mis viajes»: con la
 * ventana cerrada, el vuelo cancelado o la compra cancelada no hay botón
 * (`NO_APLICA`).
 */
export function estadoCheckinEnLista(
  estado: EstadoCheckinCompra,
): EstadoCheckinEnLista {
  switch (estado) {
    case 'DISPONIBLE':
    case 'NO_HABILITADO':
    case 'COMPLETO':
      return estado;
    default:
      return 'NO_APLICA';
  }
}
