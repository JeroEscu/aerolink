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
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import { TIPOS_DOCUMENTO } from '../../../core/formularios/validadores';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import {
  Cotizacion,
  TEXTO_CLASE,
  textoFechaHora,
  ViajeroEntrada,
  VueloCotizado,
} from '../../../core/modelos/reserva';
import { formatoDuracion } from '../../../core/modelos/vuelo';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { PagoEnCursoService } from '../../pago/pago-en-curso.service';
import {
  RUTA_BUSCAR_VUELOS,
  RUTA_PAGO,
  RUTA_RESERVA_CONFIRMADA,
  RUTA_RESERVAR_VIAJEROS,
} from '../../../core/rutas';
import { etiquetaDeVuelo } from '../lineas-reserva';
import { parametrosRecorrido, pedidoDeUrl, PedidoRecorrido } from '../parametros-recorrido';
import { RecorridoReservaService } from '../recorrido-reserva.service';

/** Un vuelo cuyo precio cambió entre el paso final y «Confirmar la reserva» (clarificación 2). */
export interface PrecioCambiado {
  codigo: number;
  antes: string;
  ahora: string;
}

interface TarjetaVuelo {
  vuelo: VueloCotizado;
  etiqueta: string;
  clase: string;
  duracion: string;
  plazo: string;
}

const NOMBRE_DOCUMENTO = new Map(TIPOS_DOCUMENTO.map((t) => [t.valor, t.nombre]));

/**
 * Paso final (HU-15, R3): «Revisa y confirma tu viaje». Muestra la cotización, los viajeros y
 * dos opciones: «Confirmar la reserva» y «Completar el pago» (pago directo, N3). Si el precio cambió,
 * se detiene y pide confirmar con el total nuevo; cualquier otro error del servidor dice que no se creó nada ni se
 * guardó ningún cupo. Sin viajeros en memoria (recarga) vuelve al formulario con los mismos
 * parámetros.
 */
@Component({
  selector: 'app-confirmar-reserva',
  imports: [MatButton, MatIcon, MatProgressBar, MatProgressSpinner, Aviso],
  templateUrl: './confirmar-reserva.html',
  styleUrl: './confirmar-reserva.scss',
})
export class ConfirmarReserva {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ReservasApiService);
  private readonly recorrido = inject(RecorridoReservaService);
  private readonly pagoEnCurso = inject(PagoEnCursoService);
  private readonly injector = inject(Injector);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  protected readonly pedido = signal<PedidoRecorrido | null>(null);
  protected readonly cotizacion = signal<Cotizacion | null>(null);
  protected readonly viajeros = signal<ViajeroEntrada[]>([]);

  protected readonly cargando = signal(true);
  protected readonly confirmando = signal(false);
  protected readonly errorServidor = signal<string | null>(null);
  protected readonly cambios = signal<{ totalAntes: string; vuelos: PrecioCambiado[] } | null>(
    null,
  );

  protected readonly tarjetas = computed<TarjetaVuelo[]>(() =>
    (this.cotizacion()?.vuelos ?? []).map((v, i) => ({
      vuelo: v,
      etiqueta: etiquetaDeVuelo(i),
      clase: TEXTO_CLASE[v.clase],
      duracion: formatoDuracion(v.duracionMinutos),
      plazo: textoFechaHora(v.vencimientoEstimado),
    })),
  );

  protected readonly textoBoton = computed(() => {
    const c = this.cotizacion();
    return this.cambios() !== null && c !== null
      ? `Confirmar por ${pesosDeCadena(c.total)}`
      : 'Confirmar la reserva';
  });

  protected readonly ayudaTotal = computed(() =>
    (this.cotizacion()?.vuelos.length ?? 0) > 1
      ? 'Suma de los dos vuelos, con los precios por tiquete ya con promoción.'
      : 'Precios por tiquete ya con promoción.',
  );

  private solicitud = 0;

  constructor() {
    this.ruta.queryParamMap
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((params) => void this.iniciar(params));
  }

  private async iniciar(params: ParamMap): Promise<void> {
    const pedido = pedidoDeUrl(params);
    if (pedido === null) {
      await this.router.navigateByUrl(RUTA_BUSCAR_VUELOS, { replaceUrl: true });
      return;
    }
    const viajeros = this.recorrido.viajeros();
    const cotizacion = this.recorrido.cotizacion();
    if (
      viajeros === null ||
      cotizacion === null ||
      viajeros.length !== pedido.pasajeros ||
      !this.recorrido.tieneCotizacionDe(pedido)
    ) {
      // Recarga o enlace directo: los viajeros no se guardan, así que se vuelve al formulario.
      await this.router.navigate([RUTA_RESERVAR_VIAJEROS], {
        queryParams: parametrosRecorrido(pedido),
        replaceUrl: true,
      });
      return;
    }
    this.pedido.set(pedido);
    this.cotizacion.set(cotizacion);
    this.viajeros.set(viajeros);
    this.cargando.set(false);
    afterNextRender(() => this.encabezado()?.nativeElement.focus(), { injector: this.injector });
  }

  protected pesos(valor: string): string {
    return pesosDeCadena(valor);
  }

  protected textoPasajeros(): string {
    const n = this.pedido()?.pasajeros ?? 0;
    return n === 1 ? '1 pasajero' : `${n} pasajeros`;
  }

  protected nombreCompleto(v: ViajeroEntrada): string {
    return `${v.nombres} ${v.apellidos}`;
  }

  protected documento(v: ViajeroEntrada): string {
    return `${NOMBRE_DOCUMENTO.get(v.tipoDocumento) ?? v.tipoDocumento} · ${v.documento}`;
  }

  /** «Editar viajeros»: vuelve al formulario dentro del mismo recorrido, con los datos escritos. */
  protected editarViajeros(): void {
    const pedido = this.pedido();
    if (pedido !== null) {
      void this.router.navigate([RUTA_RESERVAR_VIAJEROS], {
        queryParams: parametrosRecorrido(pedido),
      });
    }
  }

  /** «Completar el pago»: lleva al pago con estos vuelos y viajeros; todavía no se crea nada (N3). */
  protected completarPago(): void {
    const pedido = this.pedido();
    const cotizacion = this.cotizacion();
    if (pedido === null || cotizacion === null) {
      return;
    }
    this.pagoEnCurso.iniciarDirecto(pedido, cotizacion, this.viajeros());
    void this.router.navigate([RUTA_PAGO], { queryParams: parametrosRecorrido(pedido) });
  }

  protected async confirmar(): Promise<void> {
    const pedido = this.pedido();
    const cotizacion = this.cotizacion();
    if (pedido === null || cotizacion === null || this.confirmando()) {
      return;
    }
    this.confirmando.set(true);
    this.errorServidor.set(null);
    try {
      const { reservas } = await this.api.confirmar({
        vuelos: cotizacion.vuelos.map((v) => ({
          codigo: v.codigo,
          clase: v.clase,
          precioTiquete: v.precioTiquete,
        })),
        viajeros: this.viajeros(),
      });
      this.recorrido.limpiar();
      await this.router.navigate([RUTA_RESERVA_CONFIRMADA], {
        queryParams: { ids: reservas.map((r) => r.id).join(',') },
        replaceUrl: true,
      });
    } catch (err) {
      await this.mostrarError(err, cotizacion, pedido);
    } finally {
      this.confirmando.set(false);
    }
  }

  private async mostrarError(
    err: unknown,
    anterior: Cotizacion,
    pedido: PedidoRecorrido,
  ): Promise<void> {
    const codigo = codigoDeError(err);
    if (codigo === 'PRECIO_CAMBIADO') {
      await this.mostrarPrecioCambiado(anterior, pedido, mensajeDeError(err));
      return;
    }
    if (codigo === 'REGLAS_VIAJEROS' || codigo === 'VALIDACION') {
      // Un documento de los viajeros ya tiene tiquete, o falta un adulto: se corrige en el formulario.
      const errores = erroresDeCampo(err);
      this.recorrido.erroresPendientes.set(
        errores.length > 0 ? errores : [{ campo: 'viajeros', mensaje: mensajeDeError(err) }],
      );
      await this.editarViajerosConErrores(pedido);
      return;
    }
    this.errorServidor.set(mensajeDeError(err));
    this.enfocarAviso();
  }

  private async editarViajerosConErrores(pedido: PedidoRecorrido): Promise<void> {
    await this.router.navigate([RUTA_RESERVAR_VIAJEROS], {
      queryParams: parametrosRecorrido(pedido),
    });
  }

  /** Vuelve a cotizar y muestra el total anterior y el nuevo; el botón confirma con los precios nuevos. */
  private async mostrarPrecioCambiado(
    anterior: Cotizacion,
    pedido: PedidoRecorrido,
    mensaje: string,
  ): Promise<void> {
    const mia = ++this.solicitud;
    try {
      const nueva = await this.api.cotizar({ pasajeros: pedido.pasajeros, vuelos: pedido.vuelos });
      if (mia !== this.solicitud) {
        return;
      }
      const vuelos = nueva.vuelos
        .map((v, i) => ({
          codigo: v.codigo,
          antes: anterior.vuelos[i]?.precioTiquete ?? v.precioTiquete,
          ahora: v.precioTiquete,
        }))
        .filter((v) => v.antes !== v.ahora);
      this.recorrido.actualizarCotizacion(nueva);
      this.cotizacion.set(nueva);
      if (vuelos.length === 0) {
        // El precio volvió a ser el mismo: se puede intentar de nuevo con normalidad.
        this.cambios.set(null);
        this.errorServidor.set(mensaje);
      } else {
        this.cambios.set({ totalAntes: anterior.total, vuelos });
      }
    } catch (err) {
      // La nueva cotización dio otro error (sin cupos, venta cerrada…): se muestra como cualquier otro.
      this.errorServidor.set(mensajeDeError(err));
    }
    this.enfocarAviso();
  }

  private enfocarAviso(): void {
    afterNextRender(() => this.encabezado()?.nativeElement.scrollIntoView?.({ block: 'start' }), {
      injector: this.injector,
    });
  }
}
