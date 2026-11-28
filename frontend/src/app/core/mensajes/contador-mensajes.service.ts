import { inject, Injectable, signal } from '@angular/core';
import { MensajesApiService } from './mensajes-api.service';

/**
 * Respuestas sin ver del cliente, para el contador de la burbuja (MS6). `refrescar()` corre al
 * entrar y en cada navegación; abrir el panel lo deja en 0 con `fijar(0)`. Si la consulta falla,
 * conserva el último valor: no es un dato crítico.
 */
@Injectable({ providedIn: 'root' })
export class ContadorMensajesService {
  private readonly api = inject(MensajesApiService);

  readonly cantidad = signal(0);

  private consulta = 0;

  async refrescar(): Promise<void> {
    const mia = ++this.consulta;
    try {
      const { cantidad } = await this.api.noVistas();
      if (mia === this.consulta) {
        this.cantidad.set(cantidad);
      }
    } catch {
      // Sin respuesta se deja el último valor conocido.
    }
  }

  fijar(cantidad: number): void {
    this.consulta++;
    this.cantidad.set(cantidad);
  }

  /** Cierre de sesión: el siguiente usuario no ve las respuestas del anterior. */
  reiniciar(): void {
    this.consulta++;
    this.cantidad.set(0);
  }
}
