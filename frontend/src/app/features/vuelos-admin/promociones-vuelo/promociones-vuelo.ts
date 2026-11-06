import { BreakpointObserver } from '@angular/cdk/layout';
import { HttpErrorResponse } from '@angular/common/http';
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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable,
} from '@angular/material/table';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { Aviso } from '../../../compartido/aviso/aviso';
import { InsigniaVuelo } from '../../../compartido/insignia-vuelo/insignia-vuelo';
import { PrecioPromocion } from '../../../compartido/precio-promocion/precio-promocion';
import { mensajeDeError } from '../../../core/errores/error-api';
import {
  PromocionCreada,
  PromocionDesactivada,
  PromocionDeVuelo,
  PromocionesVuelo,
} from '../../../core/modelos/promocion';
import { RUTA_VUELOS_ADMIN } from '../../../core/rutas';
import { PromocionesApiService } from '../../../core/vuelos/promociones-api.service';
import {
  DatosDialogoCrearPromocion,
  DialogoCrearPromocion,
} from '../dialogo-crear-promocion/dialogo-crear-promocion';
import {
  DatosDialogoDesactivarPromocion,
  DialogoDesactivarPromocion,
  ResultadoDesactivarPromocion,
} from '../dialogo-desactivar-promocion/dialogo-desactivar-promocion';

/** Texto del efecto de una promoción en el precio (HU13-V4). */
export function textoEfecto(p: PromocionDeVuelo, mayorActiva: number | null): string {
  switch (p.efecto) {
    case 'APLICA':
      return 'La que aplica';
    case 'SIN_EFECTO':
      return mayorActiva === null
        ? 'Sin efecto mientras exista una mayor activa.'
        : `Sin efecto mientras exista una mayor activa (${mayorActiva} %).`;
    case 'DESACTIVADA':
      return 'Desactivada. No se puede reactivar.';
    case 'VUELO_NO_PROGRAMADO':
      return 'Sin efecto: el vuelo ya no está programado.';
  }
}

/** Lee `creada` del estado de la navegación y lo quita del historial: al recargar, se ve la lista. */
function tomarCreada(codigo: string): PromocionCreada | null {
  try {
    const estado = history.state as Record<string, unknown> | null;
    const creada = estado?.['creada'] as PromocionCreada | undefined;
    if (!creada) {
      return null;
    }
    const resto: Record<string, unknown> = { ...estado };
    delete resto['creada'];
    history.replaceState(resto, '');
    return String(creada.codigo) === codigo ? creada : null;
  } catch {
    return null;
  }
}

/**
 * Promociones de un vuelo (`HU13-V4`, resultado `HU13-V5`): precio que ve hoy un cliente, la
 * tabla de promociones con su efecto y «Desactivar» solo en las activas de un vuelo PROGRAMADO.
 * Si el vuelo ya no está programado es de solo lectura (Pregunta 3).
 */
@Component({
  selector: 'app-promociones-vuelo',
  imports: [
    RouterLink,
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatProgressBar,
    MatRow,
    MatRowDef,
    MatTable,
    Aviso,
    InsigniaVuelo,
    PrecioPromocion,
  ],
  templateUrl: './promociones-vuelo.html',
  styleUrl: './promociones-vuelo.scss',
})
export class PaginaPromociones {
  private readonly api = inject(PromocionesApiService);
  private readonly dialogo = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');
  private readonly avisoExito = viewChild<ElementRef<HTMLElement>>('exito');

  protected readonly rutaLista = RUTA_VUELOS_ADMIN;
  protected readonly columnas = ['porcentaje', 'estado', 'efecto', 'creada', 'accion'];

  protected readonly datos = signal<PromocionesVuelo | null>(null);
  protected readonly cargando = signal(true);
  protected readonly noEncontrado = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Resultado `HU13-V5`: la promoción recién creada, hasta que se pide ver la lista. */
  protected readonly creada = signal<PromocionCreada | null>(null);
  /** Aviso de éxito tras desactivar: la promoción y el precio vigente que quedó. */
  protected readonly desactivada = signal<{
    porcentaje: number;
    precio: PromocionDesactivada['precio'];
  } | null>(null);

  /** Menos de 600 px: tarjetas en vez de tabla. */
  protected readonly movil = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 599.98px)')
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  protected readonly programado = computed(() => this.datos()?.estado === 'PROGRAMADO');
  /** Porcentaje de la que aplica hoy, para el texto de las que no tienen efecto. */
  protected readonly mayorActiva = computed(
    () => this.datos()?.promociones.find((p) => p.efecto === 'APLICA')?.porcentaje ?? null,
  );

  private codigo = '';
  private solicitud = 0;

  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        this.codigo = params.get('codigo') ?? '';
        const creada = tomarCreada(this.codigo);
        this.creada.set(creada);
        if (creada !== null) {
          afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
        }
        this.desactivada.set(null);
        void this.cargar();
      });
  }

  protected async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    this.noEncontrado.set(false);
    try {
      const datos = await this.api.obtener(this.codigo);
      if (solicitud === this.solicitud) {
        this.datos.set(datos);
      }
    } catch (err) {
      if (solicitud === this.solicitud) {
        this.datos.set(null);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.noEncontrado.set(true);
        } else {
          this.error.set(mensajeDeError(err));
        }
      }
    } finally {
      if (solicitud === this.solicitud) {
        this.cargando.set(false);
      }
    }
  }

  /** Estado de la fila: «Activa» salvo las desactivadas. */
  protected activa(p: PromocionDeVuelo): boolean {
    return p.efecto !== 'DESACTIVADA';
  }

  protected puedeDesactivar(p: PromocionDeVuelo): boolean {
    return this.programado() && (p.efecto === 'APLICA' || p.efecto === 'SIN_EFECTO');
  }

  protected efecto(p: PromocionDeVuelo): string {
    return textoEfecto(p, this.mayorActiva());
  }

  /** `dd/MM/aaaa HH:mm` pasa a «dd/MM/aaaa · HH:mm». */
  protected creadaEn(p: PromocionDeVuelo): string {
    return p.fechaCreacion.replace(' ', ' · ');
  }

  protected crearPromocion(evento: Event): void {
    const boton = evento.currentTarget as HTMLElement;
    const datos = this.datos();
    if (datos === null) {
      return;
    }
    this.dialogo
      .open<DialogoCrearPromocion, DatosDialogoCrearPromocion, PromocionCreada>(
        DialogoCrearPromocion,
        { data: { codigo: datos.codigo }, width: '560px', maxWidth: '95vw', restoreFocus: false },
      )
      .afterClosed()
      .subscribe((resultado) => {
        if (resultado === undefined) {
          boton.focus();
          return;
        }
        this.desactivada.set(null);
        this.creada.set(resultado);
        void this.cargar();
        afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
      });
  }

  protected desactivar(p: PromocionDeVuelo, evento: Event): void {
    const boton = evento.currentTarget as HTMLElement;
    const datos = this.datos();
    if (datos === null) {
      return;
    }
    this.dialogo
      .open<
        DialogoDesactivarPromocion,
        DatosDialogoDesactivarPromocion,
        ResultadoDesactivarPromocion
      >(DialogoDesactivarPromocion, {
        data: { vuelo: datos, promocion: p },
        width: '560px',
        maxWidth: '95vw',
        restoreFocus: false,
        disableClose: true,
      })
      .afterClosed()
      .subscribe((resultado) => {
        if (resultado === undefined) {
          boton.focus();
          return;
        }
        if (resultado === 'recargar') {
          this.desactivada.set(null);
          void this.cargar();
          return;
        }
        this.desactivada.set({ porcentaje: p.porcentaje, precio: resultado.precio });
        void this.cargar().then(() =>
          afterNextRender(() => this.avisoExito()?.nativeElement.focus(), {
            injector: this.injector,
          }),
        );
      });
  }

  protected verPromociones(): void {
    this.creada.set(null);
    afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
  }
}
