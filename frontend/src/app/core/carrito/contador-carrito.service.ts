import { inject, Injectable, signal } from '@angular/core';
import { CarritoApiService } from './carrito-api.service';

/**
 * Cantidad de ítems del carrito para el contador de la barra (C10). `refrescar()` corre al entrar
 * con una sesión de cliente y después de agregar, cambiar, quitar, vaciar, reservar o pagar.
 * Si la consulta falla, el contador queda como estaba: no es un dato crítico.
 */
@Injectable({ providedIn: 'root' })
export class ContadorCarritoService {
  private readonly api = inject(CarritoApiService);

  readonly cantidad = signal(0);

  private consulta = 0;

  async refrescar(): Promise<void> {
    const mia = ++this.consulta;
    try {
      const { cantidad } = await this.api.cantidad();
      if (mia === this.consulta) {
        this.cantidad.set(cantidad);
      }
    } catch {
      // Sin respuesta se deja el último valor conocido.
    }
  }

  /** Fija la cantidad sin consultar (p. ej. con la respuesta de «Agregar al carrito»). */
  fijar(cantidad: number): void {
    this.consulta++;
    this.cantidad.set(cantidad);
  }

  /** Cierre de sesión: el siguiente usuario no ve el carrito del anterior. */
  reiniciar(): void {
    this.consulta++;
    this.cantidad.set(0);
  }
}
