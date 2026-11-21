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
import { HttpErrorResponse } from '@angular/common/http';
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, ParamMap, RouterLink } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { InsigniaReserva } from '../../../compartido/insignia-reserva/insignia-reserva';
import { mensajeDeError } from '../../../core/errores/error-api';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import {
  Reserva,
  TEXTO_CLASE,
  textoFechaHora,
  textoPasajeros,
} from '../../../core/modelos/reserva';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { RUTA_BUSCAR_VUELOS, RUTA_MIS_VIAJES, RUTA_PAGO } from '../../../core/rutas';
import { SesionService } from '../../../core/sesion/sesion.service';

/** Los identificadores de `?ids=a,b`: solo los que parecen un UUID. */
export function idsDeUrl(params: ParamMap): string[] {
  const ids = (params.get('ids') ?? '').split(',').map((i) => i.trim());
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return Array.from(new Set(ids.filter((i) => uuid.test(i)))).slice(0, 10);
}

/**
 * Reserva confirmada (HU-15, R3): una tarjeta por vuelo con su código, el plazo de pago y el total.
 * Carga cada reserva con `GET /api/reservas/:id`, así que recargar la página la vuelve a mostrar y un
 * id ajeno da «no encontrada». «Pagar ahora» lleva al pago de todas las reservas mostradas (Q3).
 */
@Component({
  selector: 'app-reserva-confirmada',
  imports: [MatAnchor, MatButton, MatIcon, MatProgressBar, RouterLink, Aviso, InsigniaReserva],
  templateUrl: './reserva-confirmada.html',
  styleUrl: './reserva-confirmada.scss',
})
export class ReservaConfirmada {
  private readonly ruta = inject(ActivatedRoute);
  private readonly api = inject(ReservasApiService);
  private readonly sesion = inject(SesionService);
  private readonly injector = inject(Injector);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  protected readonly rutaMisViajes = RUTA_MIS_VIAJES;
  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;
  protected readonly rutaPago = RUTA_PAGO;
  protected readonly correo = () => this.sesion.usuario()?.correo ?? null;

  protected readonly reservas = signal<Reserva[]>([]);
  /** «Pagar ahora» lleva al pago con todas las reservas recién creadas (Q3). */
  protected readonly paramsPago = computed(() => ({
    reservas: this.reservas()
      .map((r) => r.id)
      .join(','),
  }));
  protected readonly cargando = signal(true);
  protected readonly noEncontrada = signal(false);
  protected readonly error = signal<string | null>(null);

  private solicitud = 0;
  private ids: string[] = [];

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
    this.reservas.set([]);
    if (this.ids.length === 0) {
      this.noEncontrada.set(true);
      this.cargando.set(false);
      return;
    }
    this.cargando.set(true);
    try {
      const cargadas = await Promise.all(this.ids.map((id) => this.api.detalle(id)));
      if (mia === this.solicitud) {
        this.reservas.set(cargadas);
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

  protected clase(r: Reserva): string {
    return TEXTO_CLASE[r.clase];
  }

  protected pasajeros(r: Reserva): string {
    return textoPasajeros(r.pasajeros);
  }

  protected plazo(r: Reserva): string {
    return r.fechaVencimiento === null ? '' : textoFechaHora(r.fechaVencimiento);
  }
}
