import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, Router } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import { PaginadorNumerado } from '../../compartido/paginador-numerado/paginador-numerado';
import { mensajeDeError } from '../../core/errores/error-api';
import { paginaCorregida } from '../../core/paginacion/pagina-corregida';
import { PaginaNoticias } from '../../core/modelos/noticia';
import { NoticiasApiService } from '../../core/noticias/noticias-api.service';
import { RUTA_NOTICIAS } from '../../core/rutas';
import {
  filtroDeUrl,
  FiltroNoticias,
  OPCIONES_FILTRO,
  tipoDeFiltro,
  vacioDeFiltro,
} from './filtro-noticias';
import { TarjetaNoticia } from './tarjeta-noticia/tarjeta-noticia';

/**
 * Noticias públicas (HU-25, CU-28): filtro por tipo, contador, lista de tarjetas de solo lectura
 * de la más reciente a la más antigua, 10 por página. La vigencia la decide el backend. El filtro
 * y la página van en la URL (`?tipo=vuelos|promociones|avisos&pagina=N`): Atrás, recargar y el
 * enlace de volver de la ficha los conservan; un valor no válido es Todas o la página 1. Si la
 * página pedida no existe, se reemplaza en la URL por la última (o por la 1 si no hay noticias).
 */
@Component({
  selector: 'app-noticias',
  imports: [
    MatButton,
    MatButtonToggleGroup,
    MatButtonToggle,
    MatIcon,
    MatProgressBar,
    Aviso,
    PaginadorNumerado,
    TarjetaNoticia,
  ],
  templateUrl: './noticias.html',
  styleUrl: './noticias.scss',
})
export class Noticias {
  private readonly api = inject(NoticiasApiService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly lista = viewChild<ElementRef<HTMLElement>>('lista');

  protected readonly opciones = OPCIONES_FILTRO;
  protected readonly datos = signal<PaginaNoticias | null>(null);
  protected readonly pagina = signal(1);
  protected readonly filtro = signal<FiltroNoticias | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly valorFiltro = computed(() => this.filtro() ?? 'todas');
  protected readonly vacio = computed(() => {
    const f = this.filtro();
    return f === null ? null : vacioDeFiltro(f);
  });

  protected readonly rango = computed(() => {
    const d = this.datos();
    if (d === null || d.total === 0) {
      return '';
    }
    const inicio = (d.pagina - 1) * d.tamano + 1;
    const fin = Math.min(d.pagina * d.tamano, d.total);
    return `Mostrando ${inicio}–${fin} de ${d.total} · más recientes primero`;
  });

  /** Estado de la navegación hacia la ficha: la URL de esta página con filtro y página. */
  protected readonly estadoFicha = computed(() => ({
    volverA: this.router.serializeUrl(
      this.router.createUrlTree([RUTA_NOTICIAS], {
        queryParams: {
          ...(this.filtro() !== null ? { tipo: this.filtro() } : {}),
          ...(this.pagina() > 1 ? { pagina: this.pagina() } : {}),
        },
      }),
    ),
  }));

  private solicitud = 0;
  private enfocarAlCargar = false;

  constructor() {
    this.ruta.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const valor = params.get('pagina');
      const numero = valor !== null && /^\d{1,7}$/.test(valor) ? Number(valor) : 1;
      this.pagina.set(numero >= 1 ? numero : 1);
      this.filtro.set(filtroDeUrl(params.get('tipo')));
      void this.cargar();
    });
  }

  protected async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    let corrigiendo = false;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const datos = await this.api.listar(this.pagina(), tipoDeFiltro(this.filtro()));
      if (solicitud === this.solicitud) {
        const corregida = paginaCorregida(this.pagina(), datos.total, datos.tamano);
        if (corregida !== null) {
          // La página no existe: no se pinta y la URL pasa a la última, sin dejar rastro en Atrás.
          corrigiendo = true;
          void this.router.navigate([], {
            relativeTo: this.ruta,
            queryParams: { pagina: corregida > 1 ? corregida : null },
            queryParamsHandling: 'merge',
            replaceUrl: true,
          });
        } else {
          this.datos.set(datos);
        }
      }
    } catch (err) {
      if (solicitud === this.solicitud) {
        this.error.set(mensajeDeError(err));
      }
    } finally {
      if (solicitud === this.solicitud && !corrigiendo) {
        this.cargando.set(false);
        if (this.enfocarAlCargar) {
          this.enfocarAlCargar = false;
          this.lista()?.nativeElement.focus();
        }
      }
    }
  }

  protected cambiarPagina(pagina: number): void {
    this.enfocarAlCargar = true;
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { pagina: pagina > 1 ? pagina : null },
      queryParamsHandling: 'merge',
    });
  }

  /** Cambiar el filtro vuelve a la página 1 y lleva el foco a la lista. */
  protected cambiarFiltro(valor: FiltroNoticias | 'todas'): void {
    const nuevo = valor === 'todas' ? null : valor;
    if (nuevo === this.filtro()) {
      return;
    }
    this.enfocarAlCargar = true;
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { tipo: nuevo, pagina: null },
      queryParamsHandling: 'merge',
    });
  }

  protected verTodas(): void {
    this.cambiarFiltro('todas');
  }
}
