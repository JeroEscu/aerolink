import { Component, input } from '@angular/core';
import { pesosDeCadena } from '../../core/modelos/billetera';

/** Una fila de «Tu viaje»: un vuelo con su clase, sus pasajeros y su subtotal (cadenas de dígitos). */
export interface LineaPanel {
  /** «Vuelo de ida · 1056» */
  titulo: string;
  /** «Bogotá → Medellín · Económica» */
  detalle: string;
  pasajeros: number;
  /** Precio por tiquete */
  precio: string;
  subtotal: string;
}

/**
 * Tarjeta de resumen «Tu viaje» (DESIGN.md §7.3): una fila por vuelo, el total en tamaño de título
 * sobre una línea Marino de 2 px y, debajo, lo que se proyecte (la acción principal). La usan el
 * resumen del viaje, el formulario de viajeros y el paso final.
 */
@Component({
  selector: 'app-panel-tu-viaje',
  templateUrl: './panel-tu-viaje.html',
  styleUrl: './panel-tu-viaje.scss',
})
export class PanelTuViaje {
  readonly lineas = input.required<LineaPanel[]>();
  /** Total en dígitos enteros */
  readonly total = input.required<string>();
  readonly titulo = input('Tu viaje');

  protected pesos(valor: string): string {
    return pesosDeCadena(valor);
  }

  protected pasajeros(n: number): string {
    return n === 1 ? '1 pasajero' : `${n} pasajeros`;
  }
}
