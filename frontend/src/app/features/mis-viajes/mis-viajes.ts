import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import { PaginadorNumerado } from '../../compartido/paginador-numerado/paginador-numerado';
import { mensajeDeError } from '../../core/errores/error-api';
import {
  AvisoMisViajes,
  CompraLista,
  PaginaCompras,
  PaginaHistorial,
  PaginaReservas,
  ReservaLista,
} from '../../core/modelos/reserva';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import { RUTA_BUSCAR_VUELOS, RUTA_CHECK_IN, RUTA_PAGO } from '../../core/rutas';
import {
  DialogoCancelarReserva,
  ResultadoCancelacion,
} from './dialogo-cancelar-reserva/dialogo-cancelar-reserva';
import {
  avisoDeCompraCancelada,
  DialogoCancelarCompra,
  ResultadoCancelarCompra,
} from './dialogo-cancelar-compra/dialogo-cancelar-compra';
import { DialogoPasabordos } from './dialogo-pasabordos/dialogo-pasabordos';
import { DialogoReservaVencida } from './dialogo-reserva-vencida/dialogo-reserva-vencida';
import { TarjetaCompra } from './tarjeta-compra/tarjeta-compra';
import { TarjetaHistorial } from './tarjeta-historial/tarjeta-historial';
import { TarjetaReserva } from './tarjeta-reserva/tarjeta-reserva';

/** `?pagina=` de la URL: un entero de 1 en adelante; cualquier otro valor es la página 1. */
export function paginaDeUrl(valor: string | null): number {
  return valor !== null && /^\d{1,7}$/.test(valor) && Number(valor) >= 1 ? Number(valor) : 1;
}

export type Pestana = 'RESERVAS' | 'COMPRAS' | 'HISTORIAL';

/** `?pestana=` de la URL: `compras` o `historial`; cualquier otro valor abre Reservas. */
export function pestanaDeUrl(valor: string | null): Pestana {
  return valor === 'compras' ? 'COMPRAS' : valor === 'historial' ? 'HISTORIAL' : 'RESERVAS';
}

const PARAMETRO_PESTANA: Record<Pestana, string | null> = {
  RESERVAS: null,
  COMPRAS: 'compras',
  HISTORIAL: 'historial',
};

/** Lee el aviso de éxito que dejó el detalle al volver a la lista (`history.state`). */
function avisoDelEstado(estado: unknown): AvisoMisViajes | null {
  const aviso = (estado as { aviso?: Partial<AvisoMisViajes> } | null)?.aviso;
  return typeof aviso?.titulo === 'string' && typeof aviso.texto === 'string'
    ? { titulo: aviso.titulo, texto: aviso.texto }
    : null;
}

/**
 * Mis viajes (`HU19-V1`, `HU19-V2`, `HU19-V3`): tres pestañas en píldora con su contador. Reservas lista
 * las vigentes, Compras las pagadas de vuelos por salir (con «Cancelar compra», `HU18-V1`) e Historial
 * todo lo demás con su etiqueta, sin acciones. Cada una, de la más reciente a la más antigua y de 10 en
 * 10 (`?pestana=` y `?pagina=` en la URL). Un anuncio fijo bajo el título lleva al check-in rápido
 * (`HU23-V12`); cada compra trae sus botones de check-in y el diálogo de pasabordos (`HU23-V13`).
 * Se piden las tres listas: la activa en su página y las otras
 * en la 1, solo para los contadores. «Cancelar» abre la confirmación (`HU16-V1`); si la reserva venció
 * con la pantalla abierta, el diálogo `HU16-V3` («Ver historial») lleva a la pestaña Historial.
 */
@Component({
  selector: 'app-mis-viajes',
  imports: [
    RouterLink,
    MatAnchor,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatIcon,
    MatProgressBar,
    Aviso,
    PaginadorNumerado,
    TarjetaCompra,
    TarjetaHistorial,
    TarjetaReserva,
  ],
  templateUrl: './mis-viajes.html',
  styleUrl: './mis-viajes.scss',
})
export class MisViajes {
  private readonly api = inject(ReservasApiService);
  private readonly router = inject(Router);
  private readonly dialogo = inject(MatDialog);
  private readonly ruta = inject(ActivatedRoute);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');

  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;
  protected readonly rutaPago = RUTA_PAGO;
  protected readonly rutaCheckIn = RUTA_CHECK_IN;

  protected readonly pagina = signal(1);
  protected readonly pestana = signal<Pestana>('RESERVAS');
  protected readonly reservas = signal<PaginaReservas | null>(null);
  protected readonly compras = signal<PaginaCompras | null>(null);
  protected readonly historial = signal<PaginaHistorial | null>(null);
  /** «Mostrando 1–10 de 27 · más recientes primero» (`HU19-V3`) */
  protected readonly encabezadoHistorial = computed(() => {
    const d = this.historial();
    if (d === null || d.total === 0) {
      return '';
    }
    const desde = (d.pagina - 1) * d.tamano + 1;
    const hasta = desde + d.elementos.length - 1;
    return `Mostrando ${desde}–${hasta} de ${d.total} · más recientes primero`;
  });
  protected readonly textoCarga = computed(() => {
    const p = this.pestana();
    return p === 'COMPRAS'
      ? 'Cargando tus compras'
      : p === 'HISTORIAL'
        ? 'Cargando tu historial'
        : 'Cargando tus reservas';
  });
  protected readonly urlHistorial = computed(
    () => `/mis-viajes?pestana=historial${this.pagina() > 1 ? '&pagina=' + this.pagina() : ''}`,
  );
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly aviso = signal<AvisoMisViajes | null>(null);
  /** Mensaje del servidor cuando una cancelación de compra ya no procede (409). */
  protected readonly avisoError = signal<string | null>(null);

  private solicitud = 0;

  constructor() {
    this.aviso.set(this.tomarAviso());
    this.ruta.queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      this.pestana.set(pestanaDeUrl(params.get('pestana')));
      this.pagina.set(paginaDeUrl(params.get('pagina')));
      void this.cargar();
    });
  }

  protected async cargar(): Promise<void> {
    const mia = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    const activa = this.pestana();
    const pagina = this.pagina();
    const paginaDe = (p: Pestana) => (p === activa ? pagina : 1);
    try {
      // Se piden las tres listas para tener los tres contadores; la activa, en su página.
      const [r, c, h] = await Promise.allSettled([
        this.api.listar(paginaDe('RESERVAS')),
        this.api.listarCompras(paginaDe('COMPRAS')),
        this.api.listarHistorial(paginaDe('HISTORIAL')),
      ]);
      if (mia !== this.solicitud) {
        return;
      }
      const resultado = activa === 'COMPRAS' ? c : activa === 'HISTORIAL' ? h : r;
      if (resultado.status === 'rejected') {
        this.error.set(mensajeDeError(resultado.reason));
      }
      if (r.status === 'fulfilled') {
        this.reservas.set(r.value);
      }
      if (c.status === 'fulfilled') {
        this.compras.set(c.value);
      }
      if (h.status === 'fulfilled') {
        this.historial.set(h.value);
      }
      const datos = resultado.status === 'fulfilled' ? resultado.value : null;
      if (datos !== null) {
        const ultima = Math.max(1, Math.ceil(datos.total / datos.tamano));
        if (datos.elementos.length === 0 && datos.total > 0 && pagina > ultima) {
          // Una página que ya no existe (se canceló, venció o se pagó la última): se pasa a la última.
          await this.irAPagina(ultima, true);
          return;
        }
      }
    } finally {
      if (mia === this.solicitud) {
        this.cargando.set(false);
      }
    }
  }

  /** `HU16-V1`: confirma y cancela; luego avisa y recarga, o informa que ya venció (`HU16-V3`). */
  protected async cancelar(reserva: ReservaLista): Promise<void> {
    const resultado = await new Promise<ResultadoCancelacion | undefined>((resolver) =>
      this.dialogo
        .open<DialogoCancelarReserva, ReservaLista, ResultadoCancelacion>(DialogoCancelarReserva, {
          data: reserva,
        })
        .afterClosed()
        .subscribe(resolver),
    );
    if (resultado?.tipo === 'cancelada') {
      this.avisoError.set(null);
      this.aviso.set({
        titulo: `Reserva ${resultado.reserva.codigo} cancelada.`,
        texto: 'Liberamos los cupos. La reserva pasó a tu historial como «Cancelada».',
      });
      await this.cargar();
      this.titulo()?.nativeElement.focus({ preventScroll: true });
    } else if (resultado?.tipo === 'vencida') {
      this.aviso.set(null);
      await new Promise<void>((resolver) =>
        this.dialogo
          .open(DialogoReservaVencida, { data: { mensaje: resultado.mensaje } })
          .afterClosed()
          .subscribe(() => resolver()),
      );
      // «Ver historial» (`HU16-V3`): la reserva ya está allí como «Vencida».
      this.cambiarPestana('HISTORIAL');
      this.titulo()?.nativeElement.focus({ preventScroll: true });
    }
  }

  /** `HU18-V1`: confirma y cancela la compra; luego avisa (`HU18-V2`) y recarga, o muestra el 409. */
  protected async cancelarCompra(compra: CompraLista): Promise<void> {
    const resultado = await new Promise<ResultadoCancelarCompra | undefined>((resolver) =>
      this.dialogo
        .open<DialogoCancelarCompra, { id: string }, ResultadoCancelarCompra>(
          DialogoCancelarCompra,
          {
            data: { id: compra.id },
          },
        )
        .afterClosed()
        .subscribe(resolver),
    );
    if (resultado?.tipo === 'cancelada') {
      this.avisoError.set(null);
      this.aviso.set(avisoDeCompraCancelada(resultado.respuesta));
    } else if (resultado?.tipo === 'no-cancelable') {
      this.aviso.set(null);
      this.avisoError.set(resultado.mensaje);
    } else {
      return;
    }
    await this.cargar();
    this.titulo()?.nativeElement.focus({ preventScroll: true });
  }

  /** `HU23-V13`: los pasabordos de una compra con el check-in completo, uno por viajero. */
  protected verPasabordos(compra: CompraLista): void {
    this.dialogo.open(DialogoPasabordos, { data: compra, autoFocus: 'dialog' });
  }

  /** Toma el aviso del estado y lo quita del historial: al recargar la página no vuelve. */
  private tomarAviso(): AvisoMisViajes | null {
    const estado = this.router.currentNavigation()?.extras.state ?? history.state;
    const aviso = avisoDelEstado(estado);
    if (aviso !== null && history.state?.aviso !== undefined) {
      const resto = { ...(history.state as Record<string, unknown>) };
      delete resto['aviso'];
      history.replaceState(resto, '');
    }
    return aviso;
  }

  protected irAPagina(pagina: number, reemplazar = false): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { pagina: pagina > 1 ? pagina : null },
      queryParamsHandling: 'merge',
      replaceUrl: reemplazar,
    });
  }

  /** Cambia de pestaña: queda en la URL (`?pestana=compras|historial`) y vuelve a la página 1. */
  protected cambiarPestana(pestana: Pestana): void {
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { pestana: PARAMETRO_PESTANA[pestana], pagina: null },
      queryParamsHandling: 'merge',
    });
  }

  protected alCambiarPagina(pagina: number): void {
    void this.irAPagina(pagina).then(() =>
      this.titulo()?.nativeElement.scrollIntoView?.({ block: 'start' }),
    );
  }
}
