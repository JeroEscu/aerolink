import { computed, Injectable, signal } from '@angular/core';
import { ContinuacionCarrito, ItemConViajeros } from '../../core/modelos/carrito';
import { Cotizacion, ViajeroEntrada } from '../../core/modelos/reserva';
import { PedidoRecorrido } from '../reservar/parametros-recorrido';

export type OrigenPago = 'CARRITO' | 'DIRECTO' | 'RESERVAS';

/** Lo que se paga y lo que hay que enviar para pagarlo, según el origen (plan 018 §8.5). */
export type DatosPago =
  | {
      origen: 'CARRITO';
      cotizacion: ContinuacionCarrito;
      /** Viajeros ya validados de cada ítem, por id del ítem */
      viajeros: Map<string, ViajeroEntrada[]>;
    }
  | {
      origen: 'DIRECTO';
      pedido: PedidoRecorrido;
      cotizacion: Cotizacion;
      viajeros: ViajeroEntrada[];
    }
  | { origen: 'RESERVAS'; ids: string[] };

/**
 * Estado del pago en curso (plan 018 §8.5), solo en memoria (N3, RNF-12): los vuelos y los viajeros
 * que se pagan, y la tarjeta que se prefiere al volver de registrar o recargar. Si la página se
 * recarga queda vacío y cada pantalla vuelve al punto anterior del recorrido, sin cobrar nada.
 */
@Injectable({ providedIn: 'root' })
export class PagoEnCursoService {
  readonly datos = signal<DatosPago | null>(null);
  /** Tarjeta que viene elegida al entrar al pago (la nueva o la recargada) */
  readonly tarjetaPreferida = signal<string | null>(null);

  readonly origen = computed<OrigenPago | null>(() => this.datos()?.origen ?? null);

  /** Paga el viaje del resumen sin pasar por reserva (N3): vuelos y viajeros ya validados. */
  iniciarDirecto(
    pedido: PedidoRecorrido,
    cotizacion: Cotizacion,
    viajeros: ViajeroEntrada[],
  ): void {
    this.datos.set({ origen: 'DIRECTO', pedido, cotizacion, viajeros });
    this.tarjetaPreferida.set(null);
  }

  /** Paga los ítems seleccionados del carrito con los viajeros de cada uno. */
  iniciarCarrito(cotizacion: ContinuacionCarrito, viajeros: Map<string, ViajeroEntrada[]>): void {
    this.datos.set({ origen: 'CARRITO', cotizacion, viajeros: new Map(viajeros) });
    this.tarjetaPreferida.set(null);
  }

  /** Paga una o varias reservas vigentes (K3, Q3): el pago las carga por id, así que se puede recargar. */
  iniciarReservas(ids: string[]): void {
    this.datos.set({ origen: 'RESERVAS', ids });
  }

  /** Los ítems del pago del carrito en el formato de la API, con los precios de la cotización. */
  itemsDelCarrito(): ItemConViajeros[] {
    const d = this.datos();
    if (d === null || d.origen !== 'CARRITO') {
      return [];
    }
    return d.cotizacion.vuelos.map((v) => ({
      id: v.idItem,
      precioTiquete: v.precioTiquete,
      viajeros: d.viajeros.get(v.idItem) ?? [],
    }));
  }

  limpiar(): void {
    this.datos.set(null);
    this.tarjetaPreferida.set(null);
  }
}
