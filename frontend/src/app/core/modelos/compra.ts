import { TipoTarjeta } from './billetera';
import { ItemConViajeros } from './carrito';
import { Reintegro, Reserva, ViajeroEntrada } from './reserva';
import { ClaseVuelo } from './vuelo';

/** Contrato de `/api/pagos` (plan 018 §5.8). */

/** Cuerpo de `POST /api/pagos/carrito`. */
export interface PedidoPagoCarrito {
  idTarjeta: string;
  items: ItemConViajeros[];
}

/** Cuerpo de `POST /api/pagos/directo`: la cantidad de pasajeros es el largo de `viajeros`. */
export interface PedidoPagoDirecto {
  idTarjeta: string;
  vuelos: { codigo: number; clase: ClaseVuelo; precioTiquete: string }[];
  viajeros: ViajeroEntrada[];
}

/** Cuerpo de `POST /api/pagos/reservas`. */
export interface PedidoPagoReservas {
  idTarjeta: string;
  reservas: string[];
}

/** Respuesta 201 de los tres pagos. */
export interface CompraConfirmada {
  /** Etiqueta PAGADA, en orden ascendente de código de vuelo */
  compras: Reserva[];
  total: string;
  tarjeta: { tipo: TipoTarjeta; ultimos4: string };
}

/** Respuesta 200 de `POST /api/compras/:id/cancelacion` (plan 019 §5.1). */
export interface CompraCancelada {
  /** La compra con etiqueta CANCELADA */
  compra: Reserva;
  reintegro: Reintegro;
}
