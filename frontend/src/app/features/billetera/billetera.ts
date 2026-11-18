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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import { BilleteraApiService } from '../../core/billetera/billetera-api.service';
import { mensajeDeError } from '../../core/errores/error-api';
import { AvisoBilletera, Billetera, Tarjeta, TipoMovimiento } from '../../core/modelos/billetera';
import { RUTA_REGISTRAR_TARJETA } from '../../core/rutas';
import { AvisoMenor } from './aviso-menor/aviso-menor';
import { MovimientosTarjeta, TIPOS_MOVIMIENTO } from './movimientos-tarjeta/movimientos-tarjeta';
import { TarjetaBilletera } from './tarjeta-billetera/tarjeta-billetera';

/**
 * Tarjeta elegida (clarificación 4): la del `?tarjeta=` si está en la lista; si no, la primera
 * vigente; y si todas están vencidas, la primera. La lista ya llega ordenada por el backend.
 */
export function elegirTarjeta(tarjetas: Tarjeta[], id: string | null): Tarjeta | null {
  return (
    tarjetas.find((t) => t.id === id) ?? tarjetas.find((t) => !t.vencida) ?? tarjetas[0] ?? null
  );
}

/** Lee el aviso de éxito que dejó registrar o recargar en el estado de la navegación. */
function avisoDelEstado(estado: unknown): AvisoBilletera | null {
  const aviso = (estado as { aviso?: Partial<AvisoBilletera> } | null)?.aviso;
  return typeof aviso?.titulo === 'string' && typeof aviso.texto === 'string'
    ? { titulo: aviso.titulo, texto: aviso.texto }
    : null;
}

/**
 * Billetera (HU-22, y el resultado de HU-20 y HU-21): «Mis tarjetas» con la elegida en la URL
 * (`?tarjeta=`). El aviso de éxito llega en `history.state` y se borra de ahí para que al recargar
 * la página desaparezca. El cliente menor de edad ve solo el título y un aviso (O4).
 * Los movimientos de la elegida (`tipo` y `pagina` también en la URL) los muestra `movimientos-tarjeta`.
 */
@Component({
  selector: 'app-billetera',
  imports: [
    RouterLink,
    MatButton,
    MatIcon,
    MatProgressBar,
    Aviso,
    AvisoMenor,
    MovimientosTarjeta,
    TarjetaBilletera,
  ],
  templateUrl: './billetera.html',
  styleUrl: './billetera.scss',
})
export class PaginaBilletera {
  private readonly api = inject(BilleteraApiService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');

  protected readonly rutaRegistrar = RUTA_REGISTRAR_TARJETA;

  protected readonly datos = signal<Billetera | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly aviso = signal<AvisoBilletera | null>(null);
  private readonly idUrl = signal<string | null>(null);
  /** Filtro y página de los movimientos, de la URL (un valor no válido es «todos» y la 1) */
  protected readonly tipo = signal<TipoMovimiento | null>(null);
  protected readonly paginaMovimientos = signal(1);

  protected readonly menor = computed(() => this.datos()?.menorDeEdad === true);
  protected readonly tarjetas = computed(() => this.datos()?.tarjetas ?? []);
  protected readonly elegida = computed(() => elegirTarjeta(this.tarjetas(), this.idUrl()));

  private solicitud = 0;

  constructor() {
    this.aviso.set(this.tomarAviso());
    this.ruta.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.idUrl.set(params.get('tarjeta'));
      const tipo = params.get('tipo') as TipoMovimiento | null;
      this.tipo.set(tipo !== null && TIPOS_MOVIMIENTO.includes(tipo) ? tipo : null);
      const pagina = params.get('pagina');
      const numero = pagina !== null && /^\d{1,7}$/.test(pagina) ? Number(pagina) : 1;
      this.paginaMovimientos.set(numero >= 1 ? numero : 1);
    });
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const datos = await this.api.consultar();
      if (solicitud === this.solicitud) {
        this.datos.set(datos);
        this.mostrarAviso();
      }
    } catch (err) {
      if (solicitud === this.solicitud) {
        this.error.set(mensajeDeError(err));
      }
    } finally {
      if (solicitud === this.solicitud) {
        this.cargando.set(false);
      }
    }
  }

  /** Cambiar el filtro vuelve a la primera página. */
  protected cambiarTipo(tipo: TipoMovimiento | null): void {
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { tipo, pagina: null },
      queryParamsHandling: 'merge',
    });
  }

  protected cambiarPagina(pagina: number): void {
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { pagina: pagina > 1 ? pagina : null },
      queryParamsHandling: 'merge',
    });
  }

  /** Con un aviso de éxito, el foco va al título: la página queda arriba y el aviso a la vista. */
  private mostrarAviso(): void {
    if (this.aviso() !== null) {
      afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
    }
  }

  /** Cambiar de tarjeta reinicia el filtro y la página de sus movimientos. */
  protected elegir(id: string): void {
    if (id === this.elegida()?.id) {
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { tarjeta: id, tipo: null, pagina: null },
      queryParamsHandling: 'merge',
    });
  }

  /** Toma el aviso del estado y lo quita del historial: al recargar la página no vuelve. */
  private tomarAviso(): AvisoBilletera | null {
    const estado = this.router.currentNavigation()?.extras.state ?? history.state;
    const aviso = avisoDelEstado(estado);
    if (aviso !== null && history.state?.aviso !== undefined) {
      const resto = { ...(history.state as Record<string, unknown>) };
      delete resto['aviso'];
      history.replaceState(resto, '');
    }
    return aviso;
  }
}
