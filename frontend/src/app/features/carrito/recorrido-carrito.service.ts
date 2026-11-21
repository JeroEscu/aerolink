import { Injectable, signal } from '@angular/core';
import { ContinuacionCarrito, VueloContinuacion } from '../../core/modelos/carrito';
import { ViajeroEntrada } from '../../core/modelos/reserva';

/** Un error por campo del servidor que el paso de viajeros de un ítem debe mostrar al abrirse. */
export interface ErrorPendiente {
  idItem: string;
  campo: string;
  mensaje: string;
}

/**
 * Estado del recorrido del carrito (plan 018 §8.4), solo en memoria (N6, RNF-12): la continuación
 * (los vuelos elegidos con su cotización) y los viajeros ya validados de cada vuelo. Si la página se
 * recarga queda vacío y las pantallas del recorrido mandan de vuelta al carrito; no se cobra ni
 * se crea nada.
 */
@Injectable({ providedIn: 'root' })
export class RecorridoCarritoService {
  readonly cotizacion = signal<ContinuacionCarrito | null>(null);
  /** Viajeros que ya pasaron la validación del servidor, por id del ítem */
  readonly viajeros = signal<Map<string, ViajeroEntrada[]>>(new Map());
  /** Errores de reglas que dejó el paso final (`REGLAS_VIAJEROS`), para mostrarlos en su campo */
  readonly erroresPendientes = signal<ErrorPendiente[]>([]);

  /** Empieza un recorrido nuevo: descarta los viajeros de uno anterior. */
  iniciar(cotizacion: ContinuacionCarrito): void {
    this.cotizacion.set(cotizacion);
    this.viajeros.set(new Map());
    this.erroresPendientes.set([]);
  }

  /** Cotización nueva de los mismos ítems (precio cambiado): conserva los viajeros. */
  actualizarCotizacion(cotizacion: ContinuacionCarrito): void {
    this.cotizacion.set(cotizacion);
  }

  guardarViajeros(idItem: string, viajeros: ViajeroEntrada[]): void {
    const nuevo = new Map(this.viajeros());
    nuevo.set(idItem, viajeros);
    this.viajeros.set(nuevo);
  }

  viajerosDe(idItem: string): ViajeroEntrada[] | null {
    return this.viajeros().get(idItem) ?? null;
  }

  /** ¿Todos los vuelos de la cotización ya tienen sus viajeros? */
  estanTodosLosViajeros(): boolean {
    const c = this.cotizacion();
    return (
      c !== null &&
      c.vuelos.length > 0 &&
      c.vuelos.every((v) => this.viajeros().get(v.idItem)?.length === v.pasajeros)
    );
  }

  /**
   * Vuelos anteriores al paso `indice` (desde 0) que ya tienen viajeros guardados y la misma
   * cantidad de pasajeros: los que ofrece «Usar los mismos viajeros del vuelo NNNN» (N2).
   */
  vuelosReutilizables(indice: number): VueloContinuacion[] {
    const c = this.cotizacion();
    if (c === null) {
      return [];
    }
    const actual = c.vuelos[indice];
    return c.vuelos
      .slice(0, indice)
      .filter(
        (v) => v.pasajeros === actual?.pasajeros && this.viajeros().get(v.idItem) !== undefined,
      );
  }

  /** Entrega los errores pendientes de un ítem una sola vez. */
  tomarErrores(idItem: string): ErrorPendiente[] {
    const todos = this.erroresPendientes();
    this.erroresPendientes.set(todos.filter((e) => e.idItem !== idItem));
    return todos.filter((e) => e.idItem === idItem);
  }

  limpiar(): void {
    this.cotizacion.set(null);
    this.viajeros.set(new Map());
    this.erroresPendientes.set([]);
  }
}
