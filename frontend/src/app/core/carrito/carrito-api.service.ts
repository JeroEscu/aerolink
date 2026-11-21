import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CambioItem,
  CantidadCarrito,
  Carrito,
  ContinuacionCarrito,
  ItemCarrito,
  PedidoAgregarCarrito,
  PedidoReservarCarrito,
} from '../modelos/carrito';
import { RespuestaReservas } from '../modelos/reserva';

/** Carrito del cliente (HU-17). Solo rol CLIENTE; el backend valida siempre. */
@Injectable({ providedIn: 'root' })
export class CarritoApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/carrito`;

  /** Agrega uno o dos vuelos (todo o nada). Devuelve cuántos ítems quedan. */
  agregar(pedido: PedidoAgregarCarrito): Promise<CantidadCarrito> {
    return firstValueFrom(this.http.post<CantidadCarrito>(`${this.base}/items`, pedido));
  }

  /** Cantidad de ítems, sin revisar el carrito (la pide la barra). */
  cantidad(): Promise<CantidadCarrito> {
    return firstValueFrom(this.http.get<CantidadCarrito>(`${this.base}/cantidad`));
  }

  /** Revisa el carrito: retira los ítems que ya no están a la venta y los informa en `retirados`. */
  revisar(): Promise<Carrito> {
    return firstValueFrom(this.http.get<Carrito>(this.base));
  }

  /** Cambia la clase o los pasajeros de un ítem; responde el ítem ya revisado. */
  cambiar(id: string, cambio: CambioItem): Promise<ItemCarrito> {
    return firstValueFrom(this.http.patch<ItemCarrito>(`${this.base}/items/${id}`, cambio));
  }

  quitar(id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${this.base}/items/${id}`));
  }

  vaciar(): Promise<void> {
    return firstValueFrom(this.http.delete<void>(this.base));
  }

  /** Comprueba los ítems elegidos sin bloquear; devuelve su cotización. */
  continuar(items: string[]): Promise<ContinuacionCarrito> {
    return firstValueFrom(
      this.http.post<ContinuacionCarrito>(`${this.base}/continuacion`, { items }),
    );
  }

  /** Pasa los ítems a RESERVADA (todos o ninguno). */
  reservar(pedido: PedidoReservarCarrito): Promise<RespuestaReservas> {
    return firstValueFrom(this.http.post<RespuestaReservas>(`${this.base}/reservas`, pedido));
  }
}
