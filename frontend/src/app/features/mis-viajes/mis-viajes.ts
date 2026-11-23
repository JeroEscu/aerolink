import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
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
import { AvisoProximaIteracion } from '../../compartido/aviso-proxima-iteracion/aviso-proxima-iteracion';
import { PaginadorNumerado } from '../../compartido/paginador-numerado/paginador-numerado';
import { mensajeDeError } from '../../core/errores/error-api';
import {
  AvisoMisViajes,
  CompraLista,
  PaginaCompras,
  PaginaReservas,
  ReservaLista,
} from '../../core/modelos/reserva';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import { RUTA_BUSCAR_VUELOS, RUTA_PAGO } from '../../core/rutas';
import {
  DialogoCancelarReserva,
  ResultadoCancelacion,
} from './dialogo-cancelar-reserva/dialogo-cancelar-reserva';
import {
  avisoDeCompraCancelada,
  DialogoCancelarCompra,
  ResultadoCancelarCompra,
} from './dialogo-cancelar-compra/dialogo-cancelar-compra';
import { DialogoReservaVencida } from './dialogo-reserva-vencida/dialogo-reserva-vencida';
import { TarjetaCompra } from './tarjeta-compra/tarjeta-compra';
import { TarjetaReserva } from './tarjeta-reserva/tarjeta-reserva';

/** Id del aviso que explica por qué Historial está deshabilitada. */
export const ID_AVISO_PESTANAS = 'aviso-pestanas';

/** `?pagina=` de la URL: un entero de 1 en adelante; cualquier otro valor es la página 1. */
export function paginaDeUrl(valor: string | null): number {
  return valor !== null && /^\d{1,7}$/.test(valor) && Number(valor) >= 1 ? Number(valor) : 1;
}

export type Pestana = 'RESERVAS' | 'COMPRAS';

/** `?pestana=` de la URL: `compras` abre Compras; cualquier otro valor, Reservas. */
export function pestanaDeUrl(valor: string | null): Pestana {
  return valor === 'compras' ? 'COMPRAS' : 'RESERVAS';
}

/** Lee el aviso de éxito que dejó el detalle al volver a la lista (`history.state`). */
function avisoDelEstado(estado: unknown): AvisoMisViajes | null {
  const aviso = (estado as { aviso?: Partial<AvisoMisViajes> } | null)?.aviso;
  return typeof aviso?.titulo === 'string' && typeof aviso.texto === 'string'
    ? { titulo: aviso.titulo, texto: aviso.texto }
    : null;
}

/**
 * Mis viajes (`HU19-V1`, HU-15): tres pestañas en píldora; solo Reservas funciona en esta feature.
 * Compras e Historial están deshabilitadas pero siguen siendo accesibles (`aria-disabled`, enfocables
 * y descritas por un aviso que dice que llegan pronto). La pestaña Reservas lista las vigentes, de la
 * más reciente a la más antigua, de 10 en 10 (`?pagina=` en la URL). «Cancelar» abre la confirmación
 * (`HU16-V1`); si la reserva venció con la pantalla abierta, el diálogo `HU16-V3` («Entendido») recarga
 * la lista. Sin «Pagar» hasta la 018.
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
    AvisoProximaIteracion,
    PaginadorNumerado,
    TarjetaCompra,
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
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');

  protected readonly idAviso = ID_AVISO_PESTANAS;
  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;
  protected readonly rutaPago = RUTA_PAGO;

  protected readonly pagina = signal(1);
  protected readonly pestana = signal<Pestana>('RESERVAS');
  protected readonly reservas = signal<PaginaReservas | null>(null);
  protected readonly compras = signal<PaginaCompras | null>(null);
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
    afterNextRender(() => this.describirPestanasDeshabilitadas());
  }

  protected async cargar(): Promise<void> {
    const mia = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    const enCompras = this.pestana() === 'COMPRAS';
    const pagina = this.pagina();
    try {
      // Se piden las dos listas para tener los dos contadores; la activa, en su página.
      const [r, c] = await Promise.allSettled([
        this.api.listar(enCompras ? 1 : pagina),
        this.api.listarCompras(enCompras ? pagina : 1),
      ]);
      if (mia !== this.solicitud) {
        return;
      }
      const activa = enCompras ? c : r;
      if (activa.status === 'rejected') {
        this.error.set(mensajeDeError(activa.reason));
      }
      if (r.status === 'fulfilled') {
        this.reservas.set(r.value);
      }
      if (c.status === 'fulfilled') {
        this.compras.set(c.value);
      }
      const datos = activa.status === 'fulfilled' ? activa.value : null;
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
        afterNextRender(() => this.describirPestanasDeshabilitadas(), { injector: this.injector });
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
        texto: 'Liberamos los cupos.',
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
      await this.cargar();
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

  /** Cambia de pestaña: queda en la URL (`?pestana=compras`) y vuelve a la página 1. */
  protected cambiarPestana(pestana: Pestana): void {
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { pestana: pestana === 'COMPRAS' ? 'compras' : null, pagina: null },
      queryParamsHandling: 'merge',
    });
  }

  protected alCambiarPagina(pagina: number): void {
    void this.irAPagina(pagina).then(() =>
      this.titulo()?.nativeElement.scrollIntoView?.({ block: 'start' }),
    );
  }

  /**
   * Los botones internos de las pestañas deshabilitadas apuntan al aviso con `aria-describedby`
   * (Material solo da `aria-label` y `aria-labelledby` a la pestaña): así el lector lo anuncia. Además
   * entran en el orden de Tab: el grupo las saca (`tabindex="-1"`) y sus flechas se las saltan, y
   * deben seguir siendo enfocables (clarificación 1). Material solo reescribe el atributo si cambia
   * su valor, y aquí no cambia.
   */
  private describirPestanasDeshabilitadas(): void {
    this.anfitrion.nativeElement
      .querySelectorAll<HTMLElement>('.mat-button-toggle-disabled button')
      .forEach((boton) => {
        boton.setAttribute('aria-describedby', ID_AVISO_PESTANAS);
        boton.setAttribute('tabindex', '0');
      });
  }
}
