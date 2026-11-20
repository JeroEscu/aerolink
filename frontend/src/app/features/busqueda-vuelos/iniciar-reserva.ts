import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { BilleteraApiService } from '../../core/billetera/billetera-api.service';
import { CarritoApiService } from '../../core/carrito/carrito-api.service';
import { ContadorCarritoService } from '../../core/carrito/contador-carrito.service';
import { codigoDeError, mensajeDeError } from '../../core/errores/error-api';
import { RUTA_RESERVAR_VIAJEROS } from '../../core/rutas';
import { SesionService } from '../../core/sesion/sesion.service';
import { VueloPedido } from '../../core/modelos/reserva';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import { parametrosRecorrido, PedidoRecorrido } from '../reservar/parametros-recorrido';
import { RecorridoReservaService } from '../reservar/recorrido-reserva.service';

/** Error de «Agregar al carrito» (`HU15-V6`): el título según el código y el mensaje del servidor. */
export interface ErrorCarrito {
  titulo: string;
  mensaje: string;
}

/** Título del aviso de error de «Agregar al carrito» según el código del backend (`HU15-V6`). */
export function tituloErrorCarrito(codigo: string | null, mensaje: string): string {
  switch (codigo) {
    case 'VUELO_EN_CARRITO':
      return 'Este viaje ya está en tu carrito.';
    case 'CARRITO_LLENO':
      return 'Tu carrito ya tiene 10 vuelos.';
    case 'LIMITE_TIQUETES':
      return 'Superas el límite de 5 tiquetes.';
    case 'VUELO_NO_DISPONIBLE':
    case 'CUPO_INSUFICIENTE': {
      const vuelo = /vuelo (\d+)/i.exec(mensaje)?.[1];
      return vuelo === undefined
        ? 'Uno de los vuelos ya no está disponible.'
        : `El vuelo ${vuelo} ya no está disponible.`;
    }
    default:
      return 'No se pudo agregar el viaje al carrito.';
  }
}

/**
 * «Reservar» y «Agregar al carrito» del resumen del viaje, compartido por el flujo 1 y el flujo 2 (cada pantalla lo provee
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
  private readonly carrito = inject(CarritoApiService);
  private readonly contador = inject(ContadorCarritoService);

  readonly menorDeEdad = signal(false);
  readonly procesando = signal(false);
  readonly error = signal<string | null>(null);

  /** «Agregar al carrito» está enviando */
  readonly agregando = signal(false);
  /** Cuántos vuelos se agregaron en el último intento exitoso (`HU15-V5`) */
  readonly agregados = signal<number | null>(null);
  readonly errorCarrito = signal<ErrorCarrito | null>(null);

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
      await this.pedirSesion();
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

  /**
   * «Agregar al carrito» (C1): el visitante pide sesión y no se agrega solo (J1); el cliente, también
   * el menor (O4), envía los vuelos con su clase. Todo o nada: si falla, el servidor dice por qué.
   */
  async agregarAlCarrito(pedido: { pasajeros: number; vuelos: VueloPedido[] }): Promise<void> {
    if (this.agregando()) {
      return;
    }
    if (this.sesion.rol() === null) {
      await this.pedirSesion();
      return;
    }
    this.agregados.set(null);
    this.errorCarrito.set(null);
    this.agregando.set(true);
    try {
      const { cantidad } = await this.carrito.agregar(pedido);
      this.contador.fijar(cantidad);
      this.agregados.set(pedido.vuelos.length);
    } catch (err) {
      const mensaje = mensajeDeError(err);
      this.errorCarrito.set({ titulo: tituloErrorCarrito(codigoDeError(err), mensaje), mensaje });
    } finally {
      this.agregando.set(false);
    }
  }

  private async pedirSesion(): Promise<void> {
    const { DialogoPedirSesion } = await import('./dialogo-pedir-sesion/dialogo-pedir-sesion');
    this.dialogo.open(DialogoPedirSesion, { autoFocus: 'first-tabbable' });
  }

  /** El resumen cambió (clase, vuelo): el error o el éxito anteriores ya no aplican. */
  limpiarError(): void {
    this.error.set(null);
    this.errorCarrito.set(null);
    this.agregados.set(null);
  }
}
