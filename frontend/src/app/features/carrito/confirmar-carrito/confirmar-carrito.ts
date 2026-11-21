import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Router } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { CarritoApiService } from '../../../core/carrito/carrito-api.service';
import { ContadorCarritoService } from '../../../core/carrito/contador-carrito.service';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import { TIPOS_DOCUMENTO } from '../../../core/formularios/validadores';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import { ContinuacionCarrito, VueloContinuacion } from '../../../core/modelos/carrito';
import {
  TEXTO_CLASE,
  textoFechaHora,
  textoPasajeros,
  ViajeroEntrada,
} from '../../../core/modelos/reserva';
import { formatoDuracion } from '../../../core/modelos/vuelo';
import {
  RUTA_CARRITO,
  RUTA_CARRITO_VIAJEROS,
  RUTA_PAGO,
  RUTA_RESERVA_CONFIRMADA,
} from '../../../core/rutas';
import { PagoEnCursoService } from '../../pago/pago-en-curso.service';
import { RecorridoCarritoService } from '../recorrido-carrito.service';

/** Un vuelo cuyo precio cambió entre el paso final y «Confirmar la reserva». */
export interface PrecioCambiadoItem {
  codigo: number;
  antes: string;
  ahora: string;
}

interface TarjetaVuelo {
  vuelo: VueloContinuacion;
  /** «Vuelo 1 de 2» */
  posicion: string;
  clase: string;
  duracion: string;
  plazo: string;
  pasajeros: string;
  viajeros: ViajeroEntrada[];
}

const NOMBRE_DOCUMENTO = new Map(TIPOS_DOCUMENTO.map((t) => [t.valor, t.nombre]));
/** `items.2.viajeros.1.documento` o `items.2.viajeros` */
const CAMPO_ITEM = /^items\.(\d+)\.(viajeros(?:\.\d+\.[A-Za-z]+)?)$/;

/**
 * Paso final del carrito (`HU17-V8`, N3, N4): «Revisa y confirma tus vuelos». Muestra cada vuelo con su
 * plazo, los viajeros de cada uno y el total, con las dos opciones: «Confirmar la reserva» (todos los
 * ítems pasan a RESERVADA o ninguno) y «Completar el pago». Si el precio cambió, se detiene y pide
 * confirmar con el total nuevo; si un viajero incumple una regla, vuelve a la página de ese vuelo. Sin
 * viajeros en memoria (recarga) vuelve al carrito.
 */
@Component({
  selector: 'app-confirmar-carrito',
  imports: [MatButton, MatIcon, MatProgressSpinner, Aviso],
  templateUrl: './confirmar-carrito.html',
  styleUrl: './confirmar-carrito.scss',
})
export class ConfirmarCarrito {
  private readonly router = inject(Router);
  private readonly api = inject(CarritoApiService);
  private readonly contador = inject(ContadorCarritoService);
  private readonly recorrido = inject(RecorridoCarritoService);
  private readonly pagoEnCurso = inject(PagoEnCursoService);
  private readonly injector = inject(Injector);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  protected readonly rutaCarrito = RUTA_CARRITO;
  protected readonly cotizacion = signal<ContinuacionCarrito | null>(null);
  protected readonly confirmando = signal(false);
  protected readonly errorServidor = signal<string | null>(null);
  protected readonly cambios = signal<{
    totalAntes: string;
    vuelos: PrecioCambiadoItem[];
  } | null>(null);

  protected readonly tarjetas = computed<TarjetaVuelo[]>(() => {
    const c = this.cotizacion();
    const n = c?.vuelos.length ?? 0;
    return (c?.vuelos ?? []).map((v, i) => ({
      vuelo: v,
      posicion: `Vuelo ${i + 1} de ${n}`,
      clase: TEXTO_CLASE[v.clase],
      duracion: formatoDuracion(v.duracionMinutos),
      plazo: textoFechaHora(v.vencimientoEstimado),
      pasajeros: textoPasajeros(v.pasajeros),
      viajeros: this.recorrido.viajerosDe(v.idItem) ?? [],
    }));
  });

  protected readonly textoBoton = computed(() => {
    const c = this.cotizacion();
    return this.cambios() !== null && c !== null
      ? `Confirmar por ${pesosDeCadena(c.total)}`
      : 'Confirmar la reserva';
  });

  protected readonly ayudaTotal = computed(() =>
    (this.cotizacion()?.vuelos.length ?? 0) > 1
      ? 'Suma de los vuelos, con los precios por tiquete ya con promoción.'
      : 'Precio por tiquete ya con promoción.',
  );

  private solicitud = 0;

  constructor() {
    void this.iniciar();
  }

  private async iniciar(): Promise<void> {
    if (!this.recorrido.estanTodosLosViajeros()) {
      // Recarga o enlace directo: los viajeros no se guardan (N6), se vuelve al carrito.
      await this.router.navigateByUrl(RUTA_CARRITO, { replaceUrl: true });
      return;
    }
    this.cotizacion.set(this.recorrido.cotizacion());
    afterNextRender(() => this.encabezado()?.nativeElement.focus(), { injector: this.injector });
  }

  protected pesos(valor: string): string {
    return pesosDeCadena(valor);
  }

  protected nombreCompleto(v: ViajeroEntrada): string {
    return `${v.nombres} ${v.apellidos}`;
  }

  protected documento(v: ViajeroEntrada): string {
    return `${NOMBRE_DOCUMENTO.get(v.tipoDocumento) ?? v.tipoDocumento} · ${v.documento}`;
  }

  /** «Editar viajeros»: vuelve al primer vuelo con los datos escritos. */
  protected editarViajeros(): void {
    void this.router.navigate([RUTA_CARRITO_VIAJEROS], { queryParams: { paso: 1 } });
  }

  /** «Completar el pago»: lleva al pago con estos vuelos y viajeros; todavía no se crea nada (N3). */
  protected completarPago(): void {
    const c = this.cotizacion();
    if (c === null || this.confirmando()) {
      return;
    }
    this.pagoEnCurso.iniciarCarrito(c, this.recorrido.viajeros());
    void this.router.navigate([RUTA_PAGO], { queryParams: { origen: 'carrito' } });
  }

  protected async confirmar(): Promise<void> {
    const c = this.cotizacion();
    if (c === null || this.confirmando()) {
      return;
    }
    this.confirmando.set(true);
    this.errorServidor.set(null);
    try {
      const { reservas } = await this.api.reservar({
        items: c.vuelos.map((v) => ({
          id: v.idItem,
          precioTiquete: v.precioTiquete,
          viajeros: this.recorrido.viajerosDe(v.idItem) ?? [],
        })),
      });
      this.recorrido.limpiar();
      void this.contador.refrescar();
      await this.router.navigate([RUTA_RESERVA_CONFIRMADA], {
        queryParams: { ids: reservas.map((r) => r.id).join(',') },
        replaceUrl: true,
      });
    } catch (err) {
      await this.mostrarError(err, c);
    } finally {
      this.confirmando.set(false);
    }
  }

  private async mostrarError(err: unknown, anterior: ContinuacionCarrito): Promise<void> {
    const codigo = codigoDeError(err);
    if (codigo === 'PRECIO_CAMBIADO') {
      await this.mostrarPrecioCambiado(anterior, mensajeDeError(err));
      return;
    }
    if (codigo === 'REGLAS_VIAJEROS' || codigo === 'VALIDACION') {
      if (await this.volverAlVueloConError(err, anterior)) {
        return;
      }
    }
    this.errorServidor.set(mensajeDeError(err));
    this.enfocarAviso();
  }

  /**
   * Un viajero incumple una regla (documento con tiquete, falta un adulto): vuelve a la página de ese
   * vuelo con el error en su campo. Devuelve `false` si el error no señala ningún vuelo.
   */
  private async volverAlVueloConError(err: unknown, c: ContinuacionCarrito): Promise<boolean> {
    const pendientes = erroresDeCampo(err).flatMap((e) => {
      const m = CAMPO_ITEM.exec(e.campo);
      const vuelo = m === null ? undefined : c.vuelos[Number(m[1])];
      return vuelo === undefined || m === null
        ? []
        : [{ idItem: vuelo.idItem, campo: m[2], mensaje: e.mensaje, indice: Number(m[1]) }];
    });
    if (pendientes.length === 0) {
      return false;
    }
    this.recorrido.erroresPendientes.set(
      pendientes.map((p) => ({ idItem: p.idItem, campo: p.campo, mensaje: p.mensaje })),
    );
    await this.router.navigate([RUTA_CARRITO_VIAJEROS], {
      queryParams: { paso: pendientes[0].indice + 1 },
    });
    return true;
  }

  /** Vuelve a cotizar y muestra el total anterior y el nuevo; el botón confirma con los precios nuevos. */
  private async mostrarPrecioCambiado(
    anterior: ContinuacionCarrito,
    mensaje: string,
  ): Promise<void> {
    const mia = ++this.solicitud;
    try {
      const nueva = await this.api.continuar(anterior.vuelos.map((v) => v.idItem));
      if (mia !== this.solicitud) {
        return;
      }
      const vuelos = nueva.vuelos
        .map((v) => ({
          codigo: v.codigo,
          antes:
            anterior.vuelos.find((a) => a.idItem === v.idItem)?.precioTiquete ?? v.precioTiquete,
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
