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
import { InsigniaReserva } from '../../../compartido/insignia-reserva/insignia-reserva';
import { mensajeDeError } from '../../../core/errores/error-api';
import { TIPOS_DOCUMENTO } from '../../../core/formularios/validadores';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import {
  Reserva,
  TEXTO_CLASE,
  textoFechaHora,
  textoPagaAntes,
  ViajeroReserva,
} from '../../../core/modelos/reserva';
import { formatoDuracion } from '../../../core/modelos/vuelo';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { RUTA_BUSCAR_VUELOS, RUTA_MIS_VIAJES } from '../../../core/rutas';

export const MENSAJE_RESERVA_NO_ENCONTRADA = 'No encontramos esa reserva.';

const NOMBRE_DOCUMENTO = new Map<string, string>(TIPOS_DOCUMENTO.map((t) => [t.valor, t.nombre]));

/**
 * Detalle de una reserva (`HU19-V6`, `/mis-viajes/:id`): código con su etiqueta, el vuelo completo
 * (salida y llegada con zona, duración), la clase, los viajeros y, a la derecha, el precio por
 * tiquete congelado, los pasajeros, el total y el plazo. Una reserva vencida o cancelada se ve con su
 * etiqueta y sin acciones. Sin «Pagar» hasta la 018.
 */
@Component({
  selector: 'app-detalle-reserva',
  imports: [MatAnchor, MatButton, MatIcon, MatProgressBar, RouterLink, Aviso, InsigniaReserva],
  templateUrl: './detalle-reserva.html',
  styleUrl: './detalle-reserva.scss',
})
export class DetalleReserva {
  private readonly api = inject(ReservasApiService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  protected readonly rutaMisViajes = RUTA_MIS_VIAJES;
  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;
  protected readonly mensajeNoEncontrada = MENSAJE_RESERVA_NO_ENCONTRADA;

  protected readonly reserva = signal<Reserva | null>(null);
  protected readonly cargando = signal(true);
  protected readonly noEncontrada = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly clase = computed(() => {
    const r = this.reserva();
    return r === null ? '' : TEXTO_CLASE[r.clase];
  });
  protected readonly duracion = computed(() => {
    const r = this.reserva();
    return r === null ? '' : formatoDuracion(r.vuelo.duracionMinutos);
  });
  protected readonly plazo = computed(() => {
    const r = this.reserva();
    return r === null ? '' : textoPagaAntes(r.fechaVencimiento);
  });
  protected readonly fechaVencida = computed(() => {
    const r = this.reserva();
    return r === null ? '' : textoFechaHora(r.fechaVencimiento);
  });
  protected readonly fechaCancelada = computed(() => {
    const f = this.reserva()?.fechaCancelacion;
    return f === null || f === undefined ? '' : textoFechaHora(f);
  });

  private id = '';
  private solicitud = 0;

  constructor() {
    this.ruta.paramMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      this.id = params.get('id') ?? '';
      void this.cargar();
    });
  }

  protected async cargar(): Promise<void> {
    const mia = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    this.noEncontrada.set(false);
    this.reserva.set(null);
    try {
      const reserva = await this.api.detalle(this.id);
      if (mia === this.solicitud) {
        this.reserva.set(reserva);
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

  protected nombreCompleto(v: ViajeroReserva): string {
    return `${v.nombres} ${v.apellidos}`;
  }

  protected documento(v: ViajeroReserva): string {
    return `${NOMBRE_DOCUMENTO.get(v.tipoDocumento) ?? v.tipoDocumento} · ${v.documento}`;
  }
}
