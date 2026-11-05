import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';

/** Lo guardado del vuelo que la edición puede cambiar. */
export interface DatosEditables {
  salida: Date;
  costoEconomica: number;
  costoPrimera: number;
  puerta: string | null;
  imagen: string | null;
}

/** Lo pedido; `undefined` = no se envió. La puerta ya viene normalizada. */
export interface PedidoEdicion {
  salida?: Date;
  costoEconomica?: number;
  costoPrimera?: number;
  puerta?: string | null;
  imagenNueva: boolean;
  quitarImagen: boolean;
}

export interface CambiosEdicion {
  salida: boolean;
  costoEconomica: boolean;
  costoPrimera: boolean;
  puerta: boolean;
  imagen: boolean;
  /** Cambia salida, costos o imagen: requiere vuelo sin ventas (V5). */
  datos: boolean;
  /** Algo cambia. */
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
  const puerta = pedido.puerta !== undefined && pedido.puerta !== actual.puerta;
  const imagen =
    pedido.imagenNueva || (pedido.quitarImagen && actual.imagen !== null);
  const datos = salida || costoEconomica || costoPrimera || imagen;
  return {
    salida,
    costoEconomica,
    costoPrimera,
    puerta,
    imagen,
    datos,
    alguno: datos || puerta,
  };
}

export type ModoEdicion = 'DATOS' | 'PUERTA' | 'LECTURA';

/** Qué se puede editar según el estado efectivo (V4) y las ventas (V5). */
export function modoEdicion(
  estadoEfectivo: EstadoVuelo,
  conVentas: boolean,
): ModoEdicion {
  if (estadoEfectivo !== EstadoVuelo.PROGRAMADO) {
    return 'LECTURA';
  }
  return conVentas ? 'PUERTA' : 'DATOS';
}
