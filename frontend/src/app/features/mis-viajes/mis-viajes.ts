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
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import { AvisoProximaIteracion } from '../../compartido/aviso-proxima-iteracion/aviso-proxima-iteracion';
import { PaginadorNumerado } from '../../compartido/paginador-numerado/paginador-numerado';
import { mensajeDeError } from '../../core/errores/error-api';
import { PaginaReservas } from '../../core/modelos/reserva';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import { RUTA_BUSCAR_VUELOS } from '../../core/rutas';
import { TarjetaReserva } from './tarjeta-reserva/tarjeta-reserva';

/** Id del aviso que explica por qué Compras e Historial están deshabilitadas. */
export const ID_AVISO_PESTANAS = 'aviso-pestanas';

/** `?pagina=` de la URL: un entero de 1 en adelante; cualquier otro valor es la página 1. */
export function paginaDeUrl(valor: string | null): number {
  return valor !== null && /^\d{1,7}$/.test(valor) && Number(valor) >= 1 ? Number(valor) : 1;
}

/**
 * Mis viajes (`HU19-V1`, HU-15): tres pestañas en píldora; solo Reservas funciona en esta feature.
 * Compras e Historial están deshabilitadas pero siguen siendo accesibles (`aria-disabled`, enfocables
 * y descritas por un aviso que dice que llegan pronto). La pestaña Reservas lista las vigentes, de la
 * más reciente a la más antigua, de 10 en 10 (`?pagina=` en la URL). Sin «Pagar» hasta la 018.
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
    TarjetaReserva,
  ],
  templateUrl: './mis-viajes.html',
  styleUrl: './mis-viajes.scss',
})
export class MisViajes {
  private readonly api = inject(ReservasApiService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');

  protected readonly idAviso = ID_AVISO_PESTANAS;
  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;

  protected readonly pagina = signal(1);
  protected readonly datos = signal<PaginaReservas | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);

  private solicitud = 0;

  constructor() {
    this.ruta.queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      this.pagina.set(paginaDeUrl(params.get('pagina')));
      void this.cargar();
    });
    afterNextRender(() => this.describirPestanasDeshabilitadas());
  }

  protected async cargar(): Promise<void> {
    const mia = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const datos = await this.api.listar(this.pagina());
      if (mia !== this.solicitud) {
        return;
      }
      const ultima = Math.max(1, Math.ceil(datos.total / datos.tamano));
      if (datos.elementos.length === 0 && datos.total > 0 && this.pagina() > ultima) {
        // Una página que ya no existe (se canceló o venció la última): se pasa a la última.
        await this.irAPagina(ultima, true);
        return;
      }
      this.datos.set(datos);
    } catch (err) {
      if (mia === this.solicitud) {
        this.error.set(mensajeDeError(err));
      }
    } finally {
      if (mia === this.solicitud) {
        this.cargando.set(false);
        afterNextRender(() => this.describirPestanasDeshabilitadas(), { injector: this.injector });
      }
    }
  }

  protected irAPagina(pagina: number, reemplazar = false): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { pagina: pagina > 1 ? pagina : null },
      queryParamsHandling: 'merge',
      replaceUrl: reemplazar,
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
