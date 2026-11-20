import { Component, computed, input, output } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatIcon } from '@angular/material/icon';
import { Aviso } from '../../../compartido/aviso/aviso';
import { PrecioPromocion } from '../../../compartido/precio-promocion/precio-promocion';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import { CambioItem, ItemCarrito } from '../../../core/modelos/carrito';
import { textoPasajeros } from '../../../core/modelos/reserva';
import { ClaseVuelo, formatoDuracion } from '../../../core/modelos/vuelo';

/** Máximo de pasajeros por ítem (N7, N8). */
export const MAX_PASAJEROS_ITEM = 5;

/** Dos partes del mensaje de una marca: su primera frase (en 700) y el resto. */
export function partesDeMarca(mensaje: string): { titulo: string; detalle: string } {
  const corte = mensaje.indexOf('. ');
  return corte > 0
    ? { titulo: mensaje.slice(0, corte + 1), detalle: mensaje.slice(corte + 2) }
    : { titulo: mensaje, detalle: '' };
}

/**
 * Ítem del carrito (`HU17-V1`, «Ítem con casilla» de DESIGN.md §5): casilla para seleccionarlo, el
 * vuelo, el selector de clase, el contador de pasajeros, el precio por tiquete con su promoción y el
 * subtotal. Un ítem marcado (sin cupos o sobre el límite de 5) va sobre Fondo, con la casilla
 * deshabilitada y su aviso de Error dentro. No guarda estado: el padre decide la selección y envía los
 * cambios al servidor.
 */
@Component({
  selector: 'app-item-carrito',
  imports: [
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatCheckbox,
    MatIcon,
    MatIconButton,
    Aviso,
    PrecioPromocion,
  ],
  templateUrl: './item-carrito.html',
  styleUrl: './item-carrito.scss',
})
export class ItemDelCarrito {
  readonly item = input.required<ItemCarrito>();
  readonly seleccionado = input(false);
  /** Mientras el padre guarda un cambio de este ítem */
  readonly guardando = input(false);

  readonly seleccionar = output<boolean>();
  readonly cambiar = output<CambioItem>();
  readonly quitar = output<void>();

  protected readonly maxPasajeros = MAX_PASAJEROS_ITEM;

  protected readonly precioClase = computed(() => this.item().precios[this.item().clase]);
  protected readonly costo = computed(() => Number(this.precioClase().costo));
  protected readonly precio = computed(() => Number(this.precioClase().precio));
  protected readonly porcentaje = computed(() => {
    const p = this.precioClase().porcentajeDescuento;
    return p > 0 ? p : null;
  });
  protected readonly subtotal = computed(() => pesosDeCadena(this.item().subtotal));
  protected readonly marca = computed(() => {
    const m = this.item().marca;
    return m === null ? null : partesDeMarca(m.mensaje);
  });
  protected readonly duracion = computed(() => formatoDuracion(this.item().vuelo.duracionMinutos));
  protected readonly pasajerosTexto = computed(() => textoPasajeros(this.item().pasajeros));

  protected alCambiarClase(clase: ClaseVuelo): void {
    if (clase !== this.item().clase) {
      this.cambiar.emit({ clase });
    }
  }

  protected alCambiarPasajeros(delta: number): void {
    const n = this.item().pasajeros + delta;
    if (n >= 1 && n <= MAX_PASAJEROS_ITEM) {
      this.cambiar.emit({ pasajeros: n });
    }
  }
}
