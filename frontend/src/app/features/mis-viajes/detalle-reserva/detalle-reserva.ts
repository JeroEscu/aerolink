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
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, Router, RouterLink, UrlTree } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { InsigniaReserva } from '../../../compartido/insignia-reserva/insignia-reserva';
import { mensajeDeError } from '../../../core/errores/error-api';
import { TIPOS_DOCUMENTO } from '../../../core/formularios/validadores';
import { datoTarjeta, pesosDeCadena } from '../../../core/modelos/billetera';
import {
  AvisoDetalleReserva,
  AvisoMisViajes,
  MovimientoReserva,
  Reserva,
  SolucionViajero,
  TEXTO_CLASE,
  textoFecha,
  textoFechaHora,
  textoFechaHoraCorta,
  textoPagaAntes,
  ViajeroReserva,
} from '../../../core/modelos/reserva';
import { formatoDuracion } from '../../../core/modelos/vuelo';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { nombrePasabordo } from '../../../core/check-in/descargar-archivo';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { EstadoCheckinViajero } from '../../check-in/estado-checkin-viajero/estado-checkin-viajero';
import {
  DialogoCancelarReserva,
  ResultadoCancelacion,
} from '../dialogo-cancelar-reserva/dialogo-cancelar-reserva';
import {
  avisoDeCompraCancelada,
  DialogoCancelarCompra,
  ResultadoCancelarCompra,
} from '../dialogo-cancelar-compra/dialogo-cancelar-compra';
import { DialogoReservaVencida } from '../dialogo-reserva-vencida/dialogo-reserva-vencida';
import {
  RUTA_BUSCAR_VUELOS,
  RUTA_MIS_VIAJES,
  RUTA_PAGO,
  rutaDetalleReserva,
  rutaSolucionReserva,
} from '../../../core/rutas';

const RUTA_COMPRAS = '/mis-viajes?pestana=compras';
const RUTA_HISTORIAL = '/mis-viajes?pestana=historial';

export const MENSAJE_RESERVA_NO_ENCONTRADA = 'No encontramos esa reserva.';

/** Lee el aviso que dejó la página de la solución al llegar aquí (`state.avisoDetalle`). */
function avisoDelEstado(estado: unknown): AvisoDetalleReserva | null {
  const aviso = (estado as { avisoDetalle?: Partial<AvisoDetalleReserva> } | null)?.avisoDetalle;
  return (aviso?.tipo === 'exito' || aviso?.tipo === 'aviso') && typeof aviso.texto === 'string'
    ? { tipo: aviso.tipo, texto: aviso.texto }
    : null;
}

/** Páginas a las que puede volver el detalle: la billetera o «Mis viajes» (lista blanca). */
export function origenValido(valor: unknown): string | null {
  return typeof valor === 'string' &&
    (valor === '/billetera' || /^\/mis-viajes(?:[?#]|$)/.test(valor)) &&
    !/\/\/|\\|\.\./.test(valor)
    ? valor
    : null;
}

const NOMBRE_DOCUMENTO = new Map<string, string>(TIPOS_DOCUMENTO.map((t) => [t.valor, t.nombre]));

/**
 * Detalle de una reserva o compra (`HU19-V5` a `V7B`, `/mis-viajes/:id`): título «Compra» o «Reserva»
 * con su etiqueta, el vuelo completo, la clase y, en Viajeros, una línea por viajero con su solución de
 * fuerza mayor y el enlace a la compra nueva. A la derecha, el resumen, el motivo, las notas de
 * cancelación y los movimientos de la tarjeta de toda compra. «Cancelar reserva» (`HU16-V1`) y
 * «Cancelar compra» (`HU18-V1`) solo si proceden; las demás etiquetas no tienen acciones. Una compra
 * que viene de otra enlaza a la de origen. Al pasar de una compra a otra se recarga.
 */
@Component({
  selector: 'app-detalle-reserva',
  imports: [
    MatAnchor,
    MatButton,
    MatIcon,
    MatProgressBar,
    RouterLink,
    Aviso,
    EstadoCheckinViajero,
    InsigniaReserva,
  ],
  templateUrl: './detalle-reserva.html',
  styleUrl: './detalle-reserva.scss',
})
export class DetalleReserva {
  private readonly api = inject(ReservasApiService);
  private readonly checkIn = inject(CheckInApiService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialogo = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  protected readonly rutaMisViajes = RUTA_MIS_VIAJES;
  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;
  protected readonly rutaPago = RUTA_PAGO;
  /** Mensaje del servidor del 404 («No encontramos esa reserva.») */
  protected readonly mensajeNoEncontrada = signal(MENSAJE_RESERVA_NO_ENCONTRADA);
  /** De dónde vino (`history.state.volverA`): la billetera o «Mis viajes»; se lee en cada `:id` */
  private readonly origen = signal<string | null>(null);
  protected readonly destinoVolver = computed<UrlTree>(() => {
    const etiqueta = this.reserva()?.etiqueta;
    const porDefecto =
      etiqueta === 'PAGADA' || etiqueta === 'ELIGE_SOLUCION'
        ? RUTA_COMPRAS
        : etiqueta === undefined || etiqueta === 'RESERVADA'
          ? RUTA_MIS_VIAJES
          : RUTA_HISTORIAL;
    return this.router.parseUrl(this.origen() ?? porDefecto);
  });
  protected readonly textoVolver = computed(() =>
    this.origen() === '/billetera' ? 'Billetera' : 'Mis viajes',
  );
  /** Estado de navegación de los enlaces a otra compra: «Volver» conserva el origen inicial. */
  protected readonly estadoEnlace = computed(() =>
    this.origen() === null ? undefined : { volverA: this.origen() },
  );

  protected readonly reserva = signal<Reserva | null>(null);
  /** Resultado de elegir la solución de la fuerza mayor (clarificación 5); se quita al recargar */
  protected readonly aviso = signal<AvisoDetalleReserva | null>(null);
  protected readonly cargando = signal(true);
  protected readonly noEncontrada = signal(false);
  protected readonly error = signal<string | null>(null);

  /** «Descargar pasabordo» de cada viajero con el check-in confirmado (HU23-V14), con su sesión. */
  protected readonly pasabordos = computed(() => {
    const r = this.reserva();
    const mapa = new Map<string, { descarga: () => Promise<Blob>; nombreArchivo: string }>();
    for (const v of r?.viajeros ?? []) {
      if (r !== null && v.checkin === 'CONFIRMADO') {
        mapa.set(v.idTiquete, {
          descarga: () => this.checkIn.descargarPasabordoComprador(r.id, v.idTiquete),
          nombreArchivo: nombrePasabordo(r.codigo, v.silla),
        });
      }
    }
    return mapa;
  });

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
    return r === null || r.fechaVencimiento === null ? '' : textoPagaAntes(r.fechaVencimiento);
  });
  protected readonly fechaVencida = computed(() => {
    const r = this.reserva();
    return r === null || r.fechaVencimiento === null ? '' : textoFechaHora(r.fechaVencimiento);
  });
  /** «Cancelaste esta compra el DD/MM/AAAA. Reintegramos $X a Débito •••• NNNN.» (clarificación 4) */
  protected readonly notaCancelacionCliente = computed(() => {
    const c = this.reserva()?.cancelacionCliente;
    return c === null || c === undefined
      ? ''
      : `Cancelaste esta compra el ${textoFecha(c.fecha)}. Reintegramos ${pesosDeCadena(c.monto)} a ${datoTarjeta(c.tarjeta)}.`;
  });
  protected readonly rutaSolucion = computed(() => rutaSolucionReserva(this.reserva()?.id ?? ''));
  /** Hasta cuándo puede elegir la solución (ELIGE_SOLUCION), en hora de Colombia. */
  protected readonly plazoSolucion = computed(() => {
    const s = this.reserva()?.solucion;
    return s === null || s === undefined ? '' : textoFechaHora(s.plazo);
  });
  /**
   * Nota del reembolso automático (clarificaciones 1, 2 y 5 de la 020): «Estamos procesando el
   * reembolso.», «No elegiste una solución a tiempo. Reembolsamos $X a Débito •••• 4417 el DD/MM/AAAA.»
   * o, sin ventana, «Reembolsamos $X a Débito •••• 4417 el DD/MM/AAAA. Lamentamos los inconvenientes».
   */
  protected readonly notaReembolsoAutomatico = computed(() => {
    const a = this.reserva()?.reembolsoAutomatico;
    if (a === null || a === undefined) {
      return '';
    }
    if (a.tipo === 'EN_PROCESO') {
      return 'Estamos procesando el reembolso.';
    }
    const fecha = a.fecha === null ? '' : ` el ${textoFecha(a.fecha)}`;
    const reembolso = `Reembolsamos ${pesosDeCadena(a.monto)} a ${datoTarjeta(a.tarjeta)}${fecha}.`;
    return a.tipo === 'VENCIDO'
      ? `No elegiste una solución a tiempo. ${reembolso}`
      : `${reembolso} Lamentamos los inconvenientes`;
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
      const estado = (this.router.currentNavigation()?.extras.state ?? history.state) as {
        volverA?: unknown;
      } | null;
      this.origen.set(origenValido(estado?.volverA));
      this.aviso.set(this.tomarAviso());
      void this.cargar();
    });
  }

  /** Toma el aviso del estado y lo quita del historial: al recargar la página no vuelve. */
  private tomarAviso(): AvisoDetalleReserva | null {
    const estado = this.router.currentNavigation()?.extras.state ?? history.state;
    const aviso = avisoDelEstado(estado);
    if (aviso !== null && history.state?.avisoDetalle !== undefined) {
      const resto = { ...(history.state as Record<string, unknown>) };
      delete resto['avisoDetalle'];
      history.replaceState(resto, '');
    }
    return aviso;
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
          this.mensajeNoEncontrada.set(mensajeDeError(err));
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

  protected async cancelar(reserva: Reserva): Promise<void> {
    const resultado = await new Promise<ResultadoCancelacion | undefined>((resolver) =>
      this.dialogo
        .open<DialogoCancelarReserva, Reserva, ResultadoCancelacion>(DialogoCancelarReserva, {
          data: reserva,
        })
        .afterClosed()
        .subscribe(resolver),
    );
    if (resultado?.tipo === 'cancelada') {
      const aviso: AvisoMisViajes = {
        titulo: `Reserva ${resultado.reserva.codigo} cancelada.`,
        texto: 'Liberamos los cupos. La reserva pasó a tu historial como «Cancelada».',
      };
      await this.router.navigateByUrl(RUTA_MIS_VIAJES, { state: { aviso } });
    } else if (resultado?.tipo === 'vencida') {
      await new Promise<void>((resolver) =>
        this.dialogo
          .open(DialogoReservaVencida, { data: { mensaje: resultado.mensaje } })
          .afterClosed()
          .subscribe(() => resolver()),
      );
      // «Ver historial» (`HU16-V3`): la reserva ya está allí como «Vencida».
      await this.router.navigateByUrl(RUTA_HISTORIAL);
    }
  }

  /** `HU18-V1` desde el detalle: la compra ya está cargada. Al cancelar vuelve a Compras con el aviso. */
  protected async cancelarCompra(compra: Reserva): Promise<void> {
    const resultado = await new Promise<ResultadoCancelarCompra | undefined>((resolver) =>
      this.dialogo
        .open<DialogoCancelarCompra, Reserva, ResultadoCancelarCompra>(DialogoCancelarCompra, {
          data: compra,
        })
        .afterClosed()
        .subscribe(resolver),
    );
    if (resultado?.tipo === 'cancelada') {
      await this.router.navigateByUrl(RUTA_COMPRAS, {
        state: { aviso: avisoDeCompraCancelada(resultado.respuesta) },
      });
    } else if (resultado?.tipo === 'no-cancelable') {
      // El plazo se cerró con el diálogo abierto: se recarga y el aviso de `HU18-V3` explica el motivo.
      await this.cargar();
    }
  }

  protected etiquetaMovimiento(m: MovimientoReserva): string {
    return m.tipo === 'PAGO' ? 'Pago' : 'Reintegro';
  }

  /** El signo, no el color, distingue entradas de salidas: el pago resta y el reintegro suma. */
  protected montoMovimiento(m: MovimientoReserva): string {
    return `${m.tipo === 'PAGO' ? '−' : '+'} ${pesosDeCadena(m.monto)}`;
  }

  protected tarjetaMovimiento(m: MovimientoReserva): string {
    return `${datoTarjeta(m.tarjeta)} · ${textoFechaHoraCorta(m.fecha)}`;
  }

  protected pesos(valor: string): string {
    return pesosDeCadena(valor);
  }

  /** Una línea por viajero con su solución de fuerza mayor (clarificación 1); sin el enlace. */
  protected textoSolucion(s: SolucionViajero): string {
    const compra = s.compraNueva === null ? '' : ` · Compra ${s.compraNueva.codigo}`;
    switch (s.tipo) {
      case 'REINTEGRAR': {
        const monto = s.monto === null ? '' : ` ${pesosDeCadena(s.monto)}`;
        const tarjeta = s.tarjeta === null ? '' : ` a ${datoTarjeta(s.tarjeta)}`;
        return `Reintegramos${monto}${tarjeta} el ${textoFecha(s.fecha)}.`;
      }
      case 'REUBICAR': {
        const v = s.vueloNuevo;
        return v === null
          ? `Reubicado${compra}`
          : `Reubicado en el vuelo ${v.codigo} ${v.origen} → ${v.destino} (${v.salida.fecha}, ${v.salida.hora})${compra}`;
      }
      case 'REPROGRAMAR': {
        const v = s.vueloNuevo;
        return v === null
          ? `Reprogramado${compra}`
          : `Reprogramado para el ${v.salida.fecha} a las ${v.salida.hora}${compra}`;
      }
    }
  }

  protected textoEnlaceSolucion(s: SolucionViajero): string {
    return s.tipo === 'REUBICAR' ? 'Ver la nueva compra' : 'Ver la compra';
  }

  protected rutaCompra(id: string): string {
    return rutaDetalleReserva(id);
  }

  protected nombreCompleto(v: ViajeroReserva): string {
    return `${v.nombres} ${v.apellidos}`;
  }

  protected documento(v: ViajeroReserva): string {
    return `${NOMBRE_DOCUMENTO.get(v.tipoDocumento) ?? v.tipoDocumento} · ${v.documento}`;
  }
}
