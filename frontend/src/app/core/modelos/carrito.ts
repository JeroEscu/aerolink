import { ClaseVuelo, HoraVuelo, TipoVuelo } from './vuelo';
import { PedidoCotizacion, ViajeroEntrada, VueloCotizado } from './reserva';

/** Contrato de `/api/carrito` (plan 018 §5.1 a §5.7). El dinero viaja como cadena de dígitos enteros. */

/** Máximo de ítems del carrito (K1). */
export const MAX_ITEMS_CARRITO = 10;

/** Cuerpo de `POST /api/carrito/items`: tiene la forma de la cotización de la 017. */
export type PedidoAgregarCarrito = PedidoCotizacion;

/** Respuesta de `POST /api/carrito/items` y `GET /api/carrito/cantidad`. */
export interface CantidadCarrito {
  cantidad: number;
}

export interface PrecioClaseItem {
  /** Costo sin promoción */
  costo: string;
  /** Precio final por tiquete */
  precio: string;
  porcentajeDescuento: number;
  cupos: number;
}

/** Por qué un ítem no se puede seleccionar (N8). */
export interface MarcaItem {
  motivo: 'CUPO_INSUFICIENTE' | 'LIMITE_TIQUETES';
  mensaje: string;
}

export interface ItemCarrito {
  id: string;
  vuelo: {
    codigo: number;
    tipo: TipoVuelo;
    origen: string;
    destino: string;
    salida: HoraVuelo;
    llegada: HoraVuelo;
    duracionMinutos: number;
  };
  clase: ClaseVuelo;
  pasajeros: number;
  precios: Record<ClaseVuelo, PrecioClaseItem>;
  /** Precio de su clase × pasajeros */
  subtotal: string;
  marca: MarcaItem | null;
}

/** Un ítem que se quitó porque su vuelo ya no está a la venta (V11). */
export interface ItemRetirado {
  codigoVuelo: number;
  origen: string;
  destino: string;
  motivo: 'CANCELADO' | 'REALIZADO' | 'VENTA_CERRADA';
  mensaje: string;
}

export interface Carrito {
  items: ItemCarrito[];
  retirados: ItemRetirado[];
}

/** Cuerpo de `PATCH /api/carrito/items/:id`: al menos uno de los dos. */
export interface CambioItem {
  clase?: ClaseVuelo;
  pasajeros?: number;
}

/** Un vuelo de la continuación: la cotización de la 017 con el ítem y sus pasajeros. */
export interface VueloContinuacion extends VueloCotizado {
  idItem: string;
  pasajeros: number;
}

/** Respuesta de `POST /api/carrito/continuacion`. */
export interface ContinuacionCarrito {
  vuelos: VueloContinuacion[];
  total: string;
}

/** Un ítem que se reserva o paga: el precio que vio el cliente y sus viajeros (§5.7). */
export interface ItemConViajeros {
  id: string;
  precioTiquete: string;
  viajeros: ViajeroEntrada[];
}

/** Cuerpo de `POST /api/carrito/reservas`. */
export interface PedidoReservarCarrito {
  items: ItemConViajeros[];
}
