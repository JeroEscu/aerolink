import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { BilleteraApiService } from '../../core/billetera/billetera-api.service';
import { mensajeDeError } from '../../core/errores/error-api';
import { RUTA_RESERVAR_VIAJEROS } from '../../core/rutas';
import { SesionService } from '../../core/sesion/sesion.service';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import { parametrosRecorrido, PedidoRecorrido } from '../reservar/parametros-recorrido';
import { RecorridoReservaService } from '../reservar/recorrido-reserva.service';

/**
 * «Reservar» del resumen del viaje, compartido por el flujo 1 y el flujo 2 (cada pantalla lo provee
 * en su propio `providers`). Visitante: abre el diálogo para pedir la sesión. Cliente adulto: cotiza
 * (edad, venta, cupos y límite, clarificación 3) y, si todo pasa, abre el formulario de viajeros; si
 * no, deja el error del servidor para mostrarlo sobre el panel. El cliente menor de edad se detecta
 * con `GET /api/billetera` (`menorDeEdad`, plan §9.1); el backend igual lo rechaza (ARQ-5).
 */
@Injectable()
export class IniciarReserva {
  private readonly sesion = inject(SesionService);
  private readonly api = inject(ReservasApiService);
  private readonly billetera = inject(BilleteraApiService);
  private readonly recorrido = inject(RecorridoReservaService);
  private readonly router = inject(Router);
  private readonly dialogo = inject(MatDialog);

  readonly menorDeEdad = signal(false);
  readonly procesando = signal(false);
  readonly error = signal<string | null>(null);

  private consultaEdad = 0;

  constructor() {
    // Solo un cliente puede ser menor: se consulta al saber que la sesión es de un cliente.
    effect(() => {
      const rol = this.sesion.rol();
      untracked(() => void this.consultarEdad(rol === 'CLIENTE'));
    });
  }

  private async consultarEdad(esCliente: boolean): Promise<void> {
    const mia = ++this.consultaEdad;
    if (!esCliente) {
      this.menorDeEdad.set(false);
      return;
    }
    try {
      const datos = await this.billetera.consultar();
      if (mia === this.consultaEdad) {
        this.menorDeEdad.set(datos.menorDeEdad);
      }
    } catch {
      // Sin respuesta se deja «Reservar»: el backend rechaza al menor de todos modos.
    }
  }

  /** Pulsó «Reservar» con este viaje. `pedido.volver` es la URL del resumen. */
  async reservar(pedido: PedidoRecorrido): Promise<void> {
    if (this.procesando()) {
      return;
    }
    if (this.sesion.rol() === null) {
      const { DialogoPedirSesion } = await import('./dialogo-pedir-sesion/dialogo-pedir-sesion');
      this.dialogo.open(DialogoPedirSesion, { autoFocus: 'first-tabbable' });
      return;
    }
    this.error.set(null);
    this.procesando.set(true);
    try {
      const cotizacion = await this.api.cotizar({
        pasajeros: pedido.pasajeros,
        vuelos: pedido.vuelos,
      });
      this.recorrido.iniciar(pedido, cotizacion);
      await this.router.navigate([RUTA_RESERVAR_VIAJEROS], {
        queryParams: parametrosRecorrido(pedido),
      });
    } catch (err) {
      this.error.set(mensajeDeError(err));
    } finally {
      this.procesando.set(false);
    }
  }

  /** El resumen cambió (clase, vuelo): el error anterior ya no aplica. */
  limpiarError(): void {
    this.error.set(null);
  }
}
