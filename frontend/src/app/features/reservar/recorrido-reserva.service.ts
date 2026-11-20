import { Injectable, signal } from '@angular/core';
import { Cotizacion, ViajeroEntrada } from '../../core/modelos/reserva';
import { mismoViaje, PedidoRecorrido } from './parametros-recorrido';

/**
 * Estado del recorrido de reserva (plan §9.3), solo en memoria: el viaje y su cotización, y los
 * viajeros ya validados. No se guarda nada fuera de la página (N6, RNF-12): al recargar, el servicio
 * queda vacío y las pantallas vuelven a cotizar con lo que trae la URL.
 */
@Injectable({ providedIn: 'root' })
export class RecorridoReservaService {
  readonly pedido = signal<PedidoRecorrido | null>(null);
  readonly cotizacion = signal<Cotizacion | null>(null);
  /** Viajeros que ya pasaron la validación del servidor; `null` hasta «Continuar» */
  readonly viajeros = signal<ViajeroEntrada[] | null>(null);

  /**
   * Errores por campo que el servidor dio al confirmar (`REGLAS_VIAJEROS`): el formulario de viajeros
   * los toma y los muestra en su campo al abrirse.
   */
  readonly erroresPendientes = signal<{ campo: string; mensaje: string }[]>([]);

  /** Empieza un recorrido nuevo: descarta los viajeros de uno anterior. */
  iniciar(pedido: PedidoRecorrido, cotizacion: Cotizacion): void {
    this.pedido.set(pedido);
    this.cotizacion.set(cotizacion);
    this.viajeros.set(null);
    this.erroresPendientes.set([]);
  }

  /** Cotización nueva del mismo viaje (precio cambiado): conserva los viajeros. */
  actualizarCotizacion(cotizacion: Cotizacion): void {
    this.cotizacion.set(cotizacion);
  }

  guardarViajeros(viajeros: ViajeroEntrada[]): void {
    this.viajeros.set(viajeros);
  }

  /** Entrega los errores pendientes una sola vez. */
  tomarErrores(): { campo: string; mensaje: string }[] {
    const errores = this.erroresPendientes();
    this.erroresPendientes.set([]);
    return errores;
  }

  /** ¿El servicio ya tiene la cotización de este mismo viaje? */
  tieneCotizacionDe(pedido: PedidoRecorrido): boolean {
    const actual = this.pedido();
    return actual !== null && this.cotizacion() !== null && mismoViaje(actual, pedido);
  }

  limpiar(): void {
    this.pedido.set(null);
    this.cotizacion.set(null);
    this.viajeros.set(null);
    this.erroresPendientes.set([]);
  }
}
