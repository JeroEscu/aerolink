import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import { ImagenVuelo } from '../../compartido/imagen-vuelo/imagen-vuelo';
import { PaginadorNumerado } from '../../compartido/paginador-numerado/paginador-numerado';
import { mensajeDeError } from '../../core/errores/error-api';
import { Noticia, PaginaNoticias, TipoNoticia } from '../../core/modelos/noticia';
import { rutaFichaVuelo } from '../../core/rutas';
import { NoticiasApiService } from '../../core/noticias/noticias-api.service';

const TIPOS: Record<TipoNoticia, { texto: string; icono: string }> = {
  VUELO: { texto: 'Nuevo vuelo', icono: 'flight' },
  PROMOCION: { texto: 'Promoción', icono: 'sell' },
  CANCELACION: { texto: 'Vuelo cancelado', icono: 'block' },
};

/**
 * Noticias públicas (AP-V3, CU-28): lista de solo lectura, de la más reciente a la más antigua,
 * 10 por página. La vigencia la decide el backend. La hora de la salida ya viene con su zona
 * dentro del texto; la publicación está en hora de Colombia.
 */
@Component({
  selector: 'app-noticias',
  imports: [RouterLink, MatButton, MatIcon, MatProgressBar, Aviso, ImagenVuelo, PaginadorNumerado],
  templateUrl: './noticias.html',
  styleUrl: './noticias.scss',
})
export class Noticias {
  private readonly api = inject(NoticiasApiService);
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

  private solicitud = 0;

  constructor() {
    void this.cargar();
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
      }
    }
  }

  protected cambiarPagina(pagina: number): void {
    this.pagina.set(pagina);
    void this.cargar().then(() => this.lista()?.nativeElement.focus());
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
