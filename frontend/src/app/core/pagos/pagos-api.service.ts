import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CompraConfirmada,
  PedidoPagoCarrito,
  PedidoPagoDirecto,
  PedidoPagoReservas,
} from '../modelos/compra';

/** Pagos con el saldo de una tarjeta (HU-17): una ruta por origen. Todo o nada. */
@Injectable({ providedIn: 'root' })
export class PagosApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/pagos`;

  pagarCarrito(pedido: PedidoPagoCarrito): Promise<CompraConfirmada> {
    return firstValueFrom(this.http.post<CompraConfirmada>(`${this.base}/carrito`, pedido));
  }

  pagarDirecto(pedido: PedidoPagoDirecto): Promise<CompraConfirmada> {
    return firstValueFrom(this.http.post<CompraConfirmada>(`${this.base}/directo`, pedido));
  }

  pagarReservas(pedido: PedidoPagoReservas): Promise<CompraConfirmada> {
    return firstValueFrom(this.http.post<CompraConfirmada>(`${this.base}/reservas`, pedido));
  }
}
