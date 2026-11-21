import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { mensajeDeError } from '../../../core/errores/error-api';
import { datoTarjeta, pesosDeCadena, TipoTarjeta } from '../../../core/modelos/billetera';
import { Reserva, TEXTO_CLASE, textoPasajeros } from '../../../core/modelos/reserva';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { RUTA_BUSCAR_VUELOS, RUTA_MIS_VIAJES } from '../../../core/rutas';
import { SesionService } from '../../../core/sesion/sesion.service';
import { idsDeUrl } from '../../reservar/reserva-confirmada/reserva-confirmada';

/** Tarjeta usada en el pago, tal como llega en el estado de la navegación. */
interface TarjetaUsada {
  tipo: TipoTarjeta;
  ultimos4: string;
}

function tarjetaDelEstado(estado: unknown): TarjetaUsada | null {
  const t = (estado as { tarjeta?: Partial<TarjetaUsada> } | null)?.tarjeta;
  return (t?.tipo === 'CREDITO' || t?.tipo === 'DEBITO') && typeof t.ultimos4 === 'string'
    ? { tipo: t.tipo, ultimos4: t.ultimos4 }
    : null;
}

/**
 * Compra confirmada (`HU17-V14`, C6): una tarjeta por vuelo con «Pagado», la ruta, la fecha, la clase,
 * los pasajeros y el código de reserva; el total pagado, la tarjeta usada y los avisos del correo y del
 * asiento (se elige en el check-in, O1). Carga cada compra con `GET /api/reservas/:id`, así que recargar
 * la página la vuelve a mostrar y un id ajeno da «no encontrada». La tarjeta usada viene del estado de
 * la navegación o, al recargar, del primer movimiento PAGO de la compra.
 */
@Component({
  selector: 'app-compra-confirmada',
  imports: [MatAnchor, MatButton, MatIcon, MatProgressBar, RouterLink, Aviso],
  templateUrl: './compra-confirmada.html',
  styleUrl: './compra-confirmada.scss',
})
export class CompraConfirmada {
  private readonly ruta = inject(ActivatedRoute);
  private readonly api = inject(ReservasApiService);
  private readonly sesion = inject(SesionService);
  private readonly injector = inject(Injector);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  protected readonly rutaMisViajes = RUTA_MIS_VIAJES;
  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;
  protected readonly paramsCompras = { pestana: 'compras' };
  protected readonly correo = () => this.sesion.usuario()?.correo ?? null;

  protected readonly compras = signal<Reserva[]>([]);
  protected readonly cargando = signal(true);
  protected readonly noEncontrada = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly tarjetaDelPago = tarjetaDelEstado(history.state);
  private ids: string[] = [];
  private solicitud = 0;

  protected readonly total = computed(() =>
    this.compras()
      .reduce((suma, c) => suma + BigInt(c.total), 0n)
      .toString(),
  );

  protected readonly tarjeta = computed(() => {
    if (this.tarjetaDelPago !== null) {
      return datoTarjeta(this.tarjetaDelPago);
    }
    const pago = this.compras()
      .flatMap((c) => c.movimientos)
      .find((m) => m.tipo === 'PAGO');
    return pago === undefined ? null : datoTarjeta(pago.tarjeta);
  });

  constructor() {
    this.ruta.queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      this.ids = idsDeUrl(params);
      void this.cargar();
    });
  }

  protected async cargar(): Promise<void> {
    const mia = ++this.solicitud;
    this.error.set(null);
    this.noEncontrada.set(false);
    this.compras.set([]);
    if (this.ids.length === 0) {
      this.noEncontrada.set(true);
      this.cargando.set(false);
      return;
    }
    this.cargando.set(true);
    try {
      const cargadas = await Promise.all(this.ids.map((id) => this.api.detalle(id)));
      if (mia === this.solicitud) {
        this.compras.set(cargadas);
      }
    } catch (err) {
      if (mia === this.solicitud) {
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.noEncontrada.set(true);
        } else {
          this.error.set(mensajeDeError(err));
        }
      }
    } finally {
      if (mia === this.solicitud) {
        this.cargando.set(false);
        afterNextRender(() => this.encabezado()?.nativeElement.focus(), {
          injector: this.injector,
        });
      }
    }
  }

  protected pesos(valor: string): string {
    return pesosDeCadena(valor);
  }

  protected clase(c: Reserva): string {
    return TEXTO_CLASE[c.clase];
  }

  protected pasajeros(c: Reserva): string {
    return textoPasajeros(c.pasajeros);
  }
}
