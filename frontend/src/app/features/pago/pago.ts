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
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import { BilleteraApiService } from '../../core/billetera/billetera-api.service';
import { CarritoApiService } from '../../core/carrito/carrito-api.service';
import { ContadorCarritoService } from '../../core/carrito/contador-carrito.service';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../core/errores/error-api';
import { Tarjeta } from '../../core/modelos/billetera';
import { pesosDeCadena } from '../../core/modelos/billetera';
import { CompraConfirmada } from '../../core/modelos/compra';
import {
  Reserva,
  TEXTO_CLASE,
  textoFechaHora,
  textoPasajeros,
  ViajeroEntrada,
} from '../../core/modelos/reserva';
import { PagosApiService } from '../../core/pagos/pagos-api.service';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import {
  RUTA_BUSCAR_VUELOS,
  RUTA_CARRITO,
  RUTA_COMPRA_CONFIRMADA,
  RUTA_MIS_VIAJES,
  RUTA_REGISTRAR_TARJETA,
  RUTA_RESERVAR_CONFIRMAR,
  RUTA_RESERVAR_VIAJEROS,
  rutaRecargar,
} from '../../core/rutas';
import { RecorridoCarritoService } from '../carrito/recorrido-carrito.service';
import {
  parametrosRecorrido,
  pedidoDeUrl,
  PedidoRecorrido,
} from '../reservar/parametros-recorrido';
import { RecorridoReservaService } from '../reservar/recorrido-reserva.service';
import {
  CambioDePrecio,
  cambioDePrecio,
  LineaPago,
  lineasDeContinuacion,
  lineasDeCotizacion,
  lineasDeReservas,
  mensajeDocumentoRepetido,
} from './lineas-pago';
import { OrigenPago, PagoEnCursoService } from './pago-en-curso.service';
import { SelectorTarjeta } from './selector-tarjeta/selector-tarjeta';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Los ids de `?reservas=a,b`: solo los que parecen un UUID, sin repetir y máximo diez. */
export function idsDeReservas(params: ParamMap): string[] {
  const ids = (params.get('reservas') ?? '').split(',').map((i) => i.trim());
  return Array.from(new Set(ids.filter((i) => UUID.test(i)))).slice(0, 10);
}

/** Un error del pago listo para mostrar: el título y el mensaje del servidor con «No se cobró nada.». */
export interface ErrorDePago {
  titulo: string;
  mensaje: string;
}

const TITULO_ERROR = 'No se pudo completar el pago.';
const NADA_COBRADO = 'No se cobró nada.';

/**
 * Pago (`HU17-V9` a `V13`, `V15`, K2, K4, N3, Q3): una sola pantalla para tres orígenes: los ítems del
 * carrito, el viaje del resumen (compra directa) y una o varias reservas vigentes. Se paga con una sola
 * tarjeta, todo o nada; si algo falla el aviso lo dice y agrega «No se cobró nada.». El saldo
 * insuficiente ofrece «Recargar esta tarjeta» y sin tarjetas vigentes se ofrece «Registrar una tarjeta»;
 * las dos vuelven a este mismo pago (`?volver=`, tarjeta elegida en `history.state`). Los datos del
 * recorrido viven solo en memoria: si se recarga la página, el carrito y la compra directa vuelven a su
 * punto anterior; las reservas se cargan por id.
 */
@Component({
  selector: 'app-pago',
  imports: [MatButton, MatIcon, MatProgressBar, MatProgressSpinner, Aviso, SelectorTarjeta],
  templateUrl: './pago.html',
  styleUrl: './pago.scss',
})
export class Pago {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly billetera = inject(BilleteraApiService);
  private readonly pagos = inject(PagosApiService);
  private readonly reservasApi = inject(ReservasApiService);
  private readonly carritoApi = inject(CarritoApiService);
  private readonly contador = inject(ContadorCarritoService);
  private readonly pagoEnCurso = inject(PagoEnCursoService);
  private readonly recorridoCarrito = inject(RecorridoCarritoService);
  private readonly recorridoReserva = inject(RecorridoReservaService);
  private readonly injector = inject(Injector);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  protected readonly origen = signal<OrigenPago | null>(null);
  protected readonly reservas = signal<Reserva[]>([]);
  protected readonly tarjetas = signal<Tarjeta[]>([]);
  protected readonly seleccionada = signal<string | null>(null);
  protected readonly menorDeEdad = signal(false);

  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly pagando = signal(false);
  protected readonly error = signal<ErrorDePago | null>(null);
  /** El saldo no alcanzó: ofrece «Recargar esta tarjeta» */
  protected readonly saldoInsuficiente = signal(false);
  protected readonly cambio = signal<CambioDePrecio | null>(null);

  private solicitud = 0;
  private preferida: string | null = null;

  protected readonly datos = this.pagoEnCurso.datos;

  protected readonly lineas = computed<LineaPago[]>(() => {
    const d = this.datos();
    switch (d?.origen) {
      case 'CARRITO':
        return lineasDeContinuacion(d.cotizacion);
      case 'DIRECTO':
        return lineasDeCotizacion(d.cotizacion, d.pedido.pasajeros);
      case 'RESERVAS':
        return lineasDeReservas(this.reservas());
      default:
        return [];
    }
  });

  protected readonly total = computed(() => {
    const d = this.datos();
    switch (d?.origen) {
      case 'CARRITO':
      case 'DIRECTO':
        return d.cotizacion.total;
      case 'RESERVAS':
        return this.reservas()
          .reduce((suma, r) => suma + BigInt(r.total), 0n)
          .toString();
      default:
        return '0';
    }
  });

  protected readonly titulo = computed(() => {
    if (this.origen() !== 'RESERVAS') {
      return 'Pagar';
    }
    const rs = this.reservas();
    return rs.length === 1 ? `Pagar reserva ${rs[0].codigo}` : 'Pagar reservas';
  });

  protected readonly ayuda = computed(() =>
    this.origen() === 'RESERVAS'
      ? 'Revisa la reserva y elige la tarjeta con la que vas a pagar.'
      : 'Revisa tu compra y elige la tarjeta con la que vas a pagar.',
  );

  /** Reservas con el aviso de «Pagas antes del…» y las que ya no se pueden pagar */
  protected readonly plazos = computed(() =>
    this.reservas().map((r) => ({
      codigo: r.codigo,
      texto:
        r.fechaVencimiento === null ? '' : `Pagas antes del ${textoFechaHora(r.fechaVencimiento)}.`,
    })),
  );

  /** «Pagas el precio que congelaste…», solo si el precio actual del vuelo es otro (V15). */
  protected readonly avisosPrecioCongelado = computed(() =>
    this.reservas()
      .filter((r) => r.precioActualTiquete !== null && r.precioActualTiquete !== r.precioTiquete)
      .map(
        (r) =>
          `Pagas el precio que congelaste al reservar: ${pesosDeCadena(r.precioTiquete)} por tiquete. El precio actual del vuelo es ${pesosDeCadena(r.precioActualTiquete!)}.`,
      ),
  );

  protected readonly vigentes = computed(() => this.tarjetas().filter((t) => !t.vencida));

  protected readonly puedePagar = computed(
    () =>
      !this.cargando() &&
      !this.pagando() &&
      !this.menorDeEdad() &&
      this.seleccionada() !== null &&
      this.lineas().length > 0 &&
      this.errorCarga() === null &&
      this.noPagables().length === 0,
  );

  /** Reservas que ya no se pueden pagar (vencidas, pagadas o canceladas) */
  protected readonly noPagables = computed(() => this.reservas().filter((r) => !r.puedePagar));

  protected readonly textoBoton = computed(() =>
    this.pagando() ? 'Pagando…' : `Pagar ${pesosDeCadena(this.total())}`,
  );

  protected readonly textoVolver = computed(() => {
    switch (this.origen()) {
      case 'CARRITO':
        return 'Volver al carrito';
      case 'RESERVAS':
        return 'Volver a Mis viajes';
      default:
        return 'Volver';
    }
  });

  protected readonly precioAnterior = computed(
    () => new Map((this.cambio()?.vuelos ?? []).map((v) => [v.codigo, v.antes])),
  );

  constructor() {
    const estado = history.state as { tarjeta?: unknown } | null;
    this.preferida = typeof estado?.tarjeta === 'string' ? estado.tarjeta : null;
    this.ruta.queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      void this.iniciar(params);
    });
  }

  private async iniciar(params: ParamMap): Promise<void> {
    const mia = ++this.solicitud;
    this.error.set(null);
    this.cambio.set(null);
    this.saldoInsuficiente.set(false);
    this.errorCarga.set(null);
    this.reservas.set([]);

    if (params.get('reservas') !== null) {
      const ids = idsDeReservas(params);
      if (ids.length === 0) {
        await this.router.navigateByUrl(RUTA_MIS_VIAJES, { replaceUrl: true });
        return;
      }
      this.origen.set('RESERVAS');
      this.pagoEnCurso.iniciarReservas(ids);
    } else if (params.get('origen') === 'carrito') {
      if (this.datos()?.origen !== 'CARRITO') {
        // Recarga: los viajeros no se guardan (N3); se vuelve al carrito.
        await this.router.navigateByUrl(RUTA_CARRITO, { replaceUrl: true });
        return;
      }
      this.origen.set('CARRITO');
    } else {
      const pedido = pedidoDeUrl(params);
      if (pedido === null) {
        await this.router.navigateByUrl(RUTA_BUSCAR_VUELOS, { replaceUrl: true });
        return;
      }
      if (this.datos()?.origen !== 'DIRECTO') {
        // Recarga: sin viajeros en memoria se vuelve al formulario con los mismos parámetros.
        await this.router.navigate([RUTA_RESERVAR_VIAJEROS], {
          queryParams: parametrosRecorrido(pedido),
          replaceUrl: true,
        });
        return;
      }
      this.origen.set('DIRECTO');
    }

    this.cargando.set(true);
    try {
      await Promise.all([this.cargarReservas(mia), this.cargarTarjetas()]);
    } finally {
      if (mia === this.solicitud) {
        this.cargando.set(false);
        afterNextRender(() => this.encabezado()?.nativeElement.focus(), {
          injector: this.injector,
        });
      }
    }
  }

  private async cargarReservas(mia: number): Promise<void> {
    const d = this.datos();
    if (d?.origen !== 'RESERVAS') {
      return;
    }
    try {
      const cargadas = await Promise.all(d.ids.map((id) => this.reservasApi.detalle(id)));
      if (mia === this.solicitud) {
        this.reservas.set(cargadas);
        const bloqueada = cargadas.find((r) => !r.puedePagar);
        if (bloqueada !== undefined) {
          this.error.set({
            titulo: 'No se puede pagar.',
            mensaje:
              bloqueada.etiqueta === 'VENCIDA'
                ? `La reserva ${bloqueada.codigo} ya venció.`
                : `La reserva ${bloqueada.codigo} ya no se puede pagar.`,
          });
        }
      }
    } catch (err) {
      if (mia === this.solicitud) {
        this.errorCarga.set(mensajeDeError(err));
      }
    }
  }

  protected async cargarTarjetas(): Promise<void> {
    try {
      const datos = await this.billetera.consultar();
      this.tarjetas.set(datos.tarjetas);
      this.menorDeEdad.set(datos.menorDeEdad);
      const elegida = this.seleccionada();
      const vigentes = datos.tarjetas.filter((t) => !t.vencida);
      const quedaElegida = elegida !== null && vigentes.some((t) => t.id === elegida);
      if (!quedaElegida) {
        const deseada = this.preferida ?? this.pagoEnCurso.tarjetaPreferida();
        this.seleccionada.set((vigentes.find((t) => t.id === deseada) ?? vigentes[0])?.id ?? null);
      }
    } catch (err) {
      this.errorCarga.set(mensajeDeError(err));
    }
  }

  protected elegir(id: string): void {
    this.seleccionada.set(id);
    this.saldoInsuficiente.set(false);
    this.error.set(null);
  }

  protected urlActual(): string {
    return this.router.url;
  }

  /** «Registrar una tarjeta» y «Recargar esta tarjeta» abren la billetera y vuelven a este pago. */
  protected registrarTarjeta(): void {
    void this.router.navigate([RUTA_REGISTRAR_TARJETA], {
      queryParams: { volver: this.urlActual() },
    });
  }

  protected recargarTarjeta(): void {
    const id = this.seleccionada();
    if (id !== null) {
      void this.router.navigate([rutaRecargar(id)], { queryParams: { volver: this.urlActual() } });
    }
  }

  protected volver(): void {
    const d = this.datos();
    switch (this.origen()) {
      case 'CARRITO':
        void this.router.navigateByUrl(RUTA_CARRITO);
        break;
      case 'DIRECTO':
        if (d?.origen === 'DIRECTO') {
          void this.router.navigate([RUTA_RESERVAR_CONFIRMAR], {
            queryParams: parametrosRecorrido(d.pedido),
          });
        }
        break;
      default:
        void this.router.navigateByUrl(RUTA_MIS_VIAJES);
    }
  }

  protected async pagar(): Promise<void> {
    const idTarjeta = this.seleccionada();
    if (!this.puedePagar() || idTarjeta === null) {
      return;
    }
    this.pagando.set(true);
    this.error.set(null);
    this.saldoInsuficiente.set(false);
    try {
      const compra = await this.enviar(idTarjeta);
      this.pagoEnCurso.limpiar();
      this.recorridoCarrito.limpiar();
      this.recorridoReserva.limpiar();
      void this.contador.refrescar();
      await this.router.navigate([RUTA_COMPRA_CONFIRMADA], {
        queryParams: { ids: compra.compras.map((c) => c.id).join(',') },
        replaceUrl: true,
        state: { tarjeta: compra.tarjeta },
      });
    } catch (err) {
      await this.mostrarError(err);
    } finally {
      this.pagando.set(false);
    }
  }

  private enviar(idTarjeta: string): Promise<CompraConfirmada> {
    const d = this.datos();
    switch (d?.origen) {
      case 'CARRITO':
        return this.pagos.pagarCarrito({ idTarjeta, items: this.pagoEnCurso.itemsDelCarrito() });
      case 'DIRECTO':
        return this.pagos.pagarDirecto({
          idTarjeta,
          vuelos: d.cotizacion.vuelos.map((v) => ({
            codigo: v.codigo,
            clase: v.clase,
            precioTiquete: v.precioTiquete,
          })),
          viajeros: d.viajeros,
        });
      case 'RESERVAS':
        return this.pagos.pagarReservas({ idTarjeta, reservas: d.ids });
      default:
        return Promise.reject(new Error('Sin pago en curso'));
    }
  }

  private async mostrarError(err: unknown): Promise<void> {
    const codigo = codigoDeError(err);
    const estado = err instanceof HttpErrorResponse ? err.status : 0;
    if (codigo === 'PRECIO_CAMBIADO') {
      await this.mostrarPrecioCambiado(mensajeDeError(err));
    } else if (codigo === 'SALDO_INSUFICIENTE') {
      this.saldoInsuficiente.set(true);
      // El servidor ya empieza con «Tu saldo no alcanza.»: el título no se repite en el texto.
      const sinTitulo = mensajeDeError(err).replace(/^Tu saldo no alcanza\.\s*/, '');
      this.error.set({ titulo: 'Tu saldo no alcanza.', mensaje: this.conNada(sinTitulo) });
    } else if (estado === 404 && codigo !== 'ITEM_NO_DISPONIBLE' && this.origen() !== null) {
      // Una tarjeta ajena o inexistente: se recarga la lista.
      this.error.set({ titulo: TITULO_ERROR, mensaje: this.conNada(mensajeDeError(err)) });
      this.seleccionada.set(null);
      await this.cargarTarjetas();
    } else if (codigo === 'REGLAS_VIAJEROS' || codigo === 'VALIDACION') {
      this.error.set({ titulo: TITULO_ERROR, mensaje: this.conNada(this.textoDeReglas(err)) });
    } else {
      this.error.set({ titulo: TITULO_ERROR, mensaje: this.conNada(mensajeDeError(err)) });
    }
    afterNextRender(() => this.encabezado()?.nativeElement.scrollIntoView?.({ block: 'start' }), {
      injector: this.injector,
    });
  }

  private conNada(mensaje: string): string {
    return mensaje.includes(NADA_COBRADO) ? mensaje : `${mensaje} ${NADA_COBRADO}`;
  }

  /** J4: arma el mensaje con el documento, el nombre y el vuelo que escribió el propio cliente. */
  private textoDeReglas(err: unknown): string {
    const d = this.datos();
    const campos = erroresDeCampo(err);
    for (const { campo } of campos) {
      let viajeros: (ViajeroEntrada[] | null)[] = [];
      let vuelos: (number | null)[] = [];
      if (d?.origen === 'CARRITO') {
        viajeros = d.cotizacion.vuelos.map((v) => d.viajeros.get(v.idItem) ?? null);
        vuelos = d.cotizacion.vuelos.map((v) => v.codigo);
      } else if (d?.origen === 'DIRECTO') {
        viajeros = [d.viajeros];
        vuelos = [d.cotizacion.vuelos.length === 1 ? d.cotizacion.vuelos[0].codigo : null];
      }
      const texto = mensajeDocumentoRepetido(campo, viajeros, vuelos);
      if (texto !== null) {
        return texto;
      }
    }
    return campos.length > 0 ? campos.map((c) => c.mensaje).join(' ') : mensajeDeError(err);
  }

  /** Vuelve a cotizar y deja el total anterior, el nuevo y la diferencia; el botón paga el nuevo total. */
  private async mostrarPrecioCambiado(mensaje: string): Promise<void> {
    const d = this.datos();
    try {
      if (d?.origen === 'CARRITO') {
        const nueva = await this.carritoApi.continuar(d.cotizacion.vuelos.map((v) => v.idItem));
        this.recorridoCarrito.actualizarCotizacion(nueva);
        this.pagoEnCurso.iniciarCarrito(nueva, d.viajeros);
        this.aplicarCambio(
          cambioDePrecio(d.cotizacion.vuelos, d.cotizacion.total, nueva.vuelos, nueva.total),
          mensaje,
        );
      } else if (d?.origen === 'DIRECTO') {
        const nueva = await this.reservasApi.cotizar({
          pasajeros: d.pedido.pasajeros,
          vuelos: d.pedido.vuelos,
        });
        this.recorridoReserva.actualizarCotizacion(nueva);
        this.pagoEnCurso.iniciarDirecto(d.pedido as PedidoRecorrido, nueva, d.viajeros);
        this.aplicarCambio(
          cambioDePrecio(d.cotizacion.vuelos, d.cotizacion.total, nueva.vuelos, nueva.total),
          mensaje,
        );
      }
    } catch (err) {
      // La nueva cotización dio otro error (sin cupos, venta cerrada…): se muestra como cualquier otro.
      this.error.set({ titulo: TITULO_ERROR, mensaje: this.conNada(mensajeDeError(err)) });
    }
  }

  private aplicarCambio(cambio: CambioDePrecio | null, mensaje: string): void {
    if (cambio === null) {
      // El precio volvió a ser el mismo: se puede intentar de nuevo.
      this.error.set({ titulo: TITULO_ERROR, mensaje: this.conNada(mensaje) });
    } else {
      this.cambio.set(cambio);
    }
  }

  protected pesos(valor: string): string {
    return pesosDeCadena(valor);
  }

  protected clase(l: LineaPago): string {
    return TEXTO_CLASE[l.clase];
  }

  protected pasajeros(n: number): string {
    return textoPasajeros(n);
  }

  protected esNegativa(valor: string): boolean {
    return valor.startsWith('-');
  }

  protected diferencia(valor: string): string {
    return `${this.esNegativa(valor) ? '−' : '+'} ${pesosDeCadena(valor.replace('-', ''))}`;
  }
}
