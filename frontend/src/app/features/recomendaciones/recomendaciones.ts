import { Location } from '@angular/common';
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
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import { TarjetaRecomendacion } from '../../compartido/tarjeta-recomendacion/tarjeta-recomendacion';
import { mensajeDeError } from '../../core/errores/error-api';
import { Recomendaciones } from '../../core/modelos/recomendacion';
import { destinoVolverRecomendaciones } from '../../core/recomendaciones/volver-recomendaciones';
import { RecomendacionesApiService } from '../../core/recomendaciones/recomendaciones-api.service';
import { RUTA_BUSCAR_VUELOS, RUTA_RECOMENDACIONES } from '../../core/rutas';

/**
 * Recomendaciones del cliente, `/recomendaciones` (HU-27, CU-30; `HU27-V3`, `V5` y `V6`). Al abrirse
 * pide la lista (el backend calcula si pasaron 24 h y la marca vista); «Actualizar» fuerza el
 * cálculo y, si no trae vuelos nuevos, lo dice sin cambiar la lista. Tres estados: con vuelos,
 * sin historial y sin vuelos válidos. Sin motivo por vuelo. «Volver» regresa a la pantalla desde la
 * que se abrieron (inicio o búsqueda, con sus parámetros) o al inicio si se entró directo.
 */
@Component({
  selector: 'app-recomendaciones',
  imports: [
    RouterLink,
    MatAnchor,
    MatButton,
    MatIcon,
    MatProgressBar,
    MatProgressSpinner,
    Aviso,
    TarjetaRecomendacion,
  ],
  templateUrl: './recomendaciones.html',
  styleUrl: './recomendaciones.scss',
})
export class PaginaRecomendaciones {
  private readonly api = inject(RecomendacionesApiService);
  private readonly injector = inject(Injector);

  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;
  /** Pantalla de origen (estado de la navegación; sobrevive a recargar), ya validada. */
  protected readonly destinoVolver = destinoVolverRecomendaciones(
    (inject(Location).getState() as { volverA?: unknown } | null)?.volverA,
  );
  protected readonly enlaceVolver = inject(Router).parseUrl(this.destinoVolver);
  /** Estado de la navegación hacia la ficha: esta página y su origen, para volver a ambos. */
  protected readonly estadoFicha = {
    volverA: RUTA_RECOMENDACIONES,
    origenRecomendaciones: this.destinoVolver,
  };

  protected readonly datos = signal<Recomendaciones | null>(null);
  protected readonly cargando = signal(true);
  protected readonly actualizando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** «Actualizar» no trajo vuelos nuevos. */
  protected readonly sinNovedad = signal(false);

  protected readonly mostrarSinNovedad = computed(
    () => this.sinNovedad() && this.datos()?.estado !== 'SIN_HISTORIAL',
  );
  /** Ocupado: carga inicial o actualización. */
  protected readonly ocupado = computed(() => this.cargando() || this.actualizando());

  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');
  private accionFallida: 'abrir' | 'actualizar' = 'abrir';

  constructor() {
    void this.abrir();
  }

  protected async abrir(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    this.sinNovedad.set(false);
    try {
      this.datos.set(await this.api.abrir());
    } catch (err) {
      this.accionFallida = 'abrir';
      this.error.set(mensajeDeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  protected async actualizar(): Promise<void> {
    if (this.ocupado()) {
      return;
    }
    this.actualizando.set(true);
    this.error.set(null);
    this.sinNovedad.set(false);
    try {
      const respuesta = await this.api.actualizar();
      this.datos.set(respuesta);
      this.sinNovedad.set(!respuesta.nueva);
    } catch (err) {
      this.accionFallida = 'actualizar';
      this.error.set(mensajeDeError(err));
    } finally {
      this.actualizando.set(false);
      this.recuperarFoco();
    }
  }

  protected reintentar(): void {
    void (this.accionFallida === 'actualizar' ? this.actualizar() : this.abrir());
  }

  /** Si el botón que se pulsó desapareció con el cambio de estado, el foco va al título. */
  private recuperarFoco(): void {
    afterNextRender(
      () => {
        const activo = document.activeElement;
        if (activo === null || activo === document.body) {
          this.encabezado()?.nativeElement.focus();
        }
      },
      { injector: this.injector },
    );
  }
}
