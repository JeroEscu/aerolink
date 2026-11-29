import { inject, Injectable, signal } from '@angular/core';
import { MensajesAdminApiService } from './mensajes-admin-api.service';

/**
 * Mensajes PENDIENTES de todos los clientes, para el contador de «Mensajes» del administrador
 * (MS5). `refrescar()` corre al entrar, en cada navegación y tras responder o recibir un 409. Si la
 * consulta falla, conserva el último valor: no es un dato crítico.
 */
@Injectable({ providedIn: 'root' })
export class ContadorPendientesService {
  private readonly api = inject(MensajesAdminApiService);

  readonly cantidad = signal(0);

  private consulta = 0;

  async refrescar(): Promise<void> {
    const mia = ++this.consulta;
    try {
      const { cantidad } = await this.api.pendientes();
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

  /** Cierre de sesión: el siguiente usuario no ve el contador del anterior. */
  reiniciar(): void {
    this.consulta++;
    this.cantidad.set(0);
  }
}
