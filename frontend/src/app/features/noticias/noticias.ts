import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import { ImagenVuelo } from '../../compartido/imagen-vuelo/imagen-vuelo';
import { PaginadorNumerado } from '../../compartido/paginador-numerado/paginador-numerado';
import { mensajeDeError } from '../../core/errores/error-api';
import { Noticia, PaginaNoticias, TipoNoticia } from '../../core/modelos/noticia';
import { RUTA_NOTICIAS, rutaFichaVuelo } from '../../core/rutas';
import { NoticiasApiService } from '../../core/noticias/noticias-api.service';

const TIPOS: Record<TipoNoticia, { texto: string; icono: string }> = {
  VUELO: { texto: 'Nuevo vuelo', icono: 'flight' },
  PROMOCION: { texto: 'Promoción', icono: 'sell' },
  CANCELACION: { texto: 'Vuelo cancelado', icono: 'block' },
};

/**
 * Noticias públicas (AP-V3, CU-28): lista de solo lectura, de la más reciente a la más antigua,
 * 10 por página. La vigencia la decide el backend. La hora de la salida ya viene con su zona
 * dentro del texto; la publicación está en hora de Colombia. La página va en la URL (`?pagina=N`):
 * Atrás, recargar y el enlace de volver de la ficha la conservan; un valor no válido es la 1.
 */
@Component({
  selector: 'app-noticias',
  imports: [RouterLink, MatButton, MatIcon, MatProgressBar, Aviso, ImagenVuelo, PaginadorNumerado],
  templateUrl: './noticias.html',
  styleUrl: './noticias.scss',
})
export class Noticias {
  private readonly api = inject(NoticiasApiService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly lista = viewChild<ElementRef<HTMLElement>>('lista');

  protected readonly datos = signal<PaginaNoticias | null>(null);
  protected readonly pagina = signal(1);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly rango = computed(() => {
    const d = this.datos();
    if (d === null || d.total === 0) {
      return '';
    }
    const inicio = (d.pagina - 1) * d.tamano + 1;
    const fin = Math.min(d.pagina * d.tamano, d.total);
    return `Mostrando ${inicio}–${fin} de ${d.total} ${d.total === 1 ? 'noticia' : 'noticias'}`;
  });

  /** Estado de la navegación hacia la ficha: la URL de esta página (U14). */
  protected readonly estadoFicha = computed(() => ({
    volverA: this.router.serializeUrl(
      this.router.createUrlTree([RUTA_NOTICIAS], {
        queryParams: this.pagina() > 1 ? { pagina: this.pagina() } : {},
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
      void this.cargar();
    });
  }

  protected async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const datos = await this.api.listar(this.pagina());
      if (solicitud === this.solicitud) {
        this.datos.set(datos);
      }
    } catch (err) {
      if (solicitud === this.solicitud) {
        this.error.set(mensajeDeError(err));
      }
    } finally {
      if (solicitud === this.solicitud) {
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
    });
  }

  protected tipo(n: Noticia): { texto: string; icono: string } {
    return TIPOS[n.tipo];
  }

  /** `dd/MM/aaaa HH:mm` pasa a «dd/MM/aaaa · HH:mm». */
  protected publicada(n: Noticia): string {
    return n.fechaPublicacion.replace(' ', ' · ');
  }

  /** El contenido llega con saltos de línea: una línea por párrafo. */
  protected lineas(n: Noticia): string[] {
    return n.contenido
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '');
  }

  protected ficha(n: Noticia): string {
    return rutaFichaVuelo(n.codigoVuelo);
  }
}
