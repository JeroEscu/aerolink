import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';

/** Lo guardado del vuelo que la edición puede cambiar. */
export interface DatosEditables {
  salida: Date;
  costoEconomica: number;
  costoPrimera: number;
  imagen: string | null;
}

/** Lo pedido; `undefined` = no se envió. */
export interface PedidoEdicion {
  salida?: Date;
  costoEconomica?: number;
  costoPrimera?: number;
  imagenNueva: boolean;
  quitarImagen: boolean;
}

export interface CambiosEdicion {
  salida: boolean;
  costoEconomica: boolean;
  costoPrimera: boolean;
  imagen: boolean;
  /** Algo cambia; con ventas no se permite ningún cambio (V5). */
  alguno: boolean;
}

/** Un campo «cambia» solo si su valor difiere del guardado (Clarificación 8). */
export function cambiosDeEdicion(
  actual: DatosEditables,
  pedido: PedidoEdicion,
): CambiosEdicion {
  const salida =
    pedido.salida !== undefined &&
    pedido.salida.getTime() !== actual.salida.getTime();
  const costoEconomica =
    pedido.costoEconomica !== undefined &&
    pedido.costoEconomica !== actual.costoEconomica;
  const costoPrimera =
    pedido.costoPrimera !== undefined &&
    pedido.costoPrimera !== actual.costoPrimera;
  const imagen =
    pedido.imagenNueva || (pedido.quitarImagen && actual.imagen !== null);
  return {
    salida,
    costoEconomica,
    costoPrimera,
    imagen,
    alguno: salida || costoEconomica || costoPrimera || imagen,
  };
}

export type ModoEdicion = 'DATOS' | 'CON_VENTAS' | 'LECTURA';

/** Qué se puede editar según el estado efectivo (V4) y las ventas (V5). */
export function modoEdicion(
  estadoEfectivo: EstadoVuelo,
  conVentas: boolean,
): ModoEdicion {
  if (estadoEfectivo !== EstadoVuelo.PROGRAMADO) {
    return 'LECTURA';
  }
  return conVentas ? 'CON_VENTAS' : 'DATOS';
}
