import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CompraCancelada } from '../modelos/compra';
import { PaginaSolucion, ResultadoSolucion, SolucionEnvio } from '../modelos/fuerza-mayor';
import {
  Cotizacion,
  PaginaCompras,
  PaginaHistorial,
  PaginaReservas,
  PedidoCotizacion,
  PedidoReserva,
  Reserva,
  RespuestaReservas,
  ViajeroEntrada,
} from '../modelos/reserva';

/** Reservas del cliente (HU-15, HU-16). Solo rol CLIENTE; el backend valida siempre. */
@Injectable({ providedIn: 'root' })
export class ReservasApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/reservas`;

  /** Comprueba edad, venta, cupos y límite sin crear nada; devuelve los precios y el total. */
  cotizar(pedido: PedidoCotizacion): Promise<Cotizacion> {
    return firstValueFrom(this.http.post<Cotizacion>(`${this.base}/cotizacion`, pedido));
  }

  /** 204 si los viajeros cumplen las reglas; si no, el error trae el campo (`viajeros.0.documento`). */
  validarViajeros(vuelos: number[], viajeros: ViajeroEntrada[]): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(`${this.base}/validacion-viajeros`, { vuelos, viajeros }),
    );
  }

  confirmar(pedido: PedidoReserva): Promise<RespuestaReservas> {
    return firstValueFrom(this.http.post<RespuestaReservas>(this.base, pedido));
  }

  /** Reservas vigentes, 10 por página, de la más reciente a la más antigua. */
  listar(pagina: number): Promise<PaginaReservas> {
    const params = new HttpParams().set('pagina', pagina);
    return firstValueFrom(this.http.get<PaginaReservas>(this.base, { params }));
  }

  /** Compras pagadas de vuelos por salir, 10 por página, de la más reciente a la más antigua. */
  listarCompras(pagina: number): Promise<PaginaCompras> {
    const params = new HttpParams().set('pagina', pagina);
    return firstValueFrom(
      this.http.get<PaginaCompras>(`${environment.apiUrl}/compras`, { params }),
    );
  }

  /** Historial (vencidas, canceladas, realizadas y canceladas por la aerolínea), 10 por página. */
  listarHistorial(pagina: number): Promise<PaginaHistorial> {
    const params = new HttpParams().set('pagina', pagina);
    return firstValueFrom(
      this.http.get<PaginaHistorial>(`${environment.apiUrl}/historial`, { params }),
    );
  }

  detalle(id: string): Promise<Reserva> {
    return firstValueFrom(this.http.get<Reserva>(`${this.base}/${id}`));
  }

  /** Cancela la reserva completa (sin cuerpo). 409 `RESERVA_VENCIDA` o `RESERVA_NO_CANCELABLE`. */
  cancelar(id: string): Promise<Reserva> {
    return firstValueFrom(this.http.post<Reserva>(`${this.base}/${id}/cancelacion`, null));
  }

  /** Cancela la compra completa y reintegra el 100 % (sin cuerpo). 409 `COMPRA_NO_CANCELABLE`. */
  cancelarCompra(id: string): Promise<CompraCancelada> {
    return firstValueFrom(
      this.http.post<CompraCancelada>(`${environment.apiUrl}/compras/${id}/cancelacion`, null),
    );
  }

  /**
   * Datos para elegir la solución de una compra de un vuelo cancelado por fuerza mayor (HU-12).
   * 409 `SOLUCION_NO_DISPONIBLE` si ya tiene solución o no aplica; 409 `PLAZO_VENCIDO` si pasó el plazo.
   */
  obtenerSolucion(id: string): Promise<PaginaSolucion> {
    return firstValueFrom(this.http.get<PaginaSolucion>(`${this.base}/${id}/solucion`));
  }

  /**
   * Confirma la solución de todos los viajeros (sin cambio posterior). 400 `VALIDACION` (con
   * `errores`), 409 `CUPO_INSUFICIENTE` (con `errores`), `PLAZO_VENCIDO` o `SOLUCION_NO_DISPONIBLE`.
   */
  confirmarSolucion(id: string, soluciones: SolucionEnvio[]): Promise<ResultadoSolucion> {
    return firstValueFrom(
      this.http.post<ResultadoSolucion>(`${this.base}/${id}/solucion`, { soluciones }),
    );
  }
}
