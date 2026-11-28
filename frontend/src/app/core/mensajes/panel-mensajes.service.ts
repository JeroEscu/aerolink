import { Injectable, signal } from '@angular/core';

/**
 * Estado del panel de mensajes del cliente (HU-28): abierto o cerrado, y el elemento al que
 * vuelve el foco al cerrar (la burbuja; `null` si se llegó por `/mensajes`).
 */
@Injectable({ providedIn: 'root' })
export class PanelMensajesService {
  readonly abierto = signal(false);

  /** Elemento que abrió el panel y recibe el foco al cerrarlo. */
  origen: HTMLElement | null = null;

  abrir(origen: HTMLElement | null = null): void {
    this.origen = origen;
    this.abierto.set(true);
  }

  cerrar(): void {
    this.abierto.set(false);
  }
}
