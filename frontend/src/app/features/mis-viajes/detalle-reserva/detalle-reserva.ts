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
  AvisoMisViajes,
  MovimientoReserva,
  Reserva,
  TEXTO_CLASE,
  textoFechaHora,
  textoFechaHoraCorta,
  textoPagaAntes,
  ViajeroReserva,
} from '../../../core/modelos/reserva';
import { formatoDuracion } from '../../../core/modelos/vuelo';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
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
import { RUTA_BUSCAR_VUELOS, RUTA_MIS_VIAJES, RUTA_PAGO } from '../../../core/rutas';

const RUTA_COMPRAS = '/mis-viajes?pestana=compras';

export const MENSAJE_RESERVA_NO_ENCONTRADA = 'No encontramos esa reserva.';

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
 * Detalle de una reserva (`HU19-V6`, `/mis-viajes/:id`): código con su etiqueta, el vuelo completo
 * (salida y llegada con zona, duración), la clase, los viajeros y, a la derecha, el precio por
 * tiquete congelado, los pasajeros, el total y el plazo. Una reserva vencida o cancelada se ve con su
 * etiqueta y sin acciones. «Cancelar reserva» (`HU16-V1`) solo si `puedeCancelar`; al cancelar vuelve a
 * Mis viajes con el aviso, y si ya venció (`HU16-V3`) «Entendido» recarga este detalle. Sin «Pagar»
 * hasta la 018.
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
  private readonly router = inject(Router);
  private readonly dialogo = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  protected readonly rutaMisViajes = RUTA_MIS_VIAJES;
  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;
  protected readonly rutaPago = RUTA_PAGO;
  /** Mensaje del servidor del 404: «No encontramos esa reserva.» o el de «detalle no disponible». */
  protected readonly mensajeNoEncontrada = signal(MENSAJE_RESERVA_NO_ENCONTRADA);
  protected readonly esNoDisponible = computed(
    () => this.mensajeNoEncontrada() !== MENSAJE_RESERVA_NO_ENCONTRADA,
  );
  /** De dónde vino (`history.state.volverA`): la billetera o «Mis viajes» */
  private readonly origen = origenValido((history.state as { volverA?: unknown } | null)?.volverA);
  protected readonly destinoVolver = computed<UrlTree>(() => {
    const porDefecto = this.reserva()?.etiqueta === 'PAGADA' ? RUTA_COMPRAS : RUTA_MIS_VIAJES;
    return this.router.parseUrl(this.origen ?? porDefecto);
  });
  protected readonly textoVolver = computed(() =>
    this.origen === '/billetera' ? 'Billetera' : 'Mis viajes',
  );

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
    return r === null || r.fechaVencimiento === null ? '' : textoPagaAntes(r.fechaVencimiento);
  });
  protected readonly fechaVencida = computed(() => {
    const r = this.reserva();
    return r === null || r.fechaVencimiento === null ? '' : textoFechaHora(r.fechaVencimiento);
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
        texto: 'Liberamos los cupos.',
      };
      await this.router.navigateByUrl(RUTA_MIS_VIAJES, { state: { aviso } });
    } else if (resultado?.tipo === 'vencida') {
      await new Promise<void>((resolver) =>
        this.dialogo
          .open(DialogoReservaVencida, { data: { mensaje: resultado.mensaje } })
          .afterClosed()
          .subscribe(() => resolver()),
      );
      await this.cargar();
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

  protected nombreCompleto(v: ViajeroReserva): string {
    return `${v.nombres} ${v.apellidos}`;
  }

  protected documento(v: ViajeroReserva): string {
    return `${NOMBRE_DOCUMENTO.get(v.tipoDocumento) ?? v.tipoDocumento} · ${v.documento}`;
  }
}
