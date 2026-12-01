import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import { PaginadorNumerado } from '../../compartido/paginador-numerado/paginador-numerado';
import { mensajeDeError } from '../../core/errores/error-api';
import { MensajesAdminApiService } from '../../core/mensajes/mensajes-admin-api.service';
import { EstadoMensaje, PaginaBandeja } from '../../core/modelos/mensaje';
import { textoFechaHoraCorta } from '../../core/modelos/reserva';
import { RUTA_MENSAJES_ADMIN, rutaMensajeAdmin } from '../../core/rutas';

/** Pestaña de la bandeja en la URL (`?estado=respondidos`); sin valor son los pendientes. */
type Pestana = 'pendientes' | 'respondidos';

/** Desde esta cantidad de letras una palabra se aísla para recortarse con «…» si no cabe. */
const PALABRA_LARGA = 14;

const ESTADO_DE: Record<Pestana, EstadoMensaje> = {
  pendientes: 'PENDIENTE',
  respondidos: 'RESPONDIDO',
};

/**
 * Bandeja de mensajes del administrador (HU-29, `HU29-V1`, `V2`, `V7`): dos pestañas excluyentes,
 * 10 por página. Los pendientes van del más antiguo al más reciente (por la fecha del mensaje) y
 * los respondidos del más reciente al más antiguo (por la fecha de la atención; la fecha que muestra
 * cada fila sigue siendo la del mensaje). Pestaña y página van
 * en la URL (`?estado=respondidos&pagina=N`), como en noticias; un valor no válido es Pendientes o
 * la página 1.
 */
@Component({
  selector: 'app-bandeja-mensajes',
  imports: [
    RouterLink,
    MatButton,
    MatButtonToggleGroup,
    MatButtonToggle,
    MatIcon,
    MatProgressBar,
    Aviso,
    PaginadorNumerado,
  ],
  templateUrl: './bandeja-mensajes.html',
  styleUrl: './bandeja-mensajes.scss',
})
export class BandejaMensajes {
  private readonly api = inject(MensajesAdminApiService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly lista = viewChild<ElementRef<HTMLElement>>('lista');

  protected readonly datos = signal<PaginaBandeja | null>(null);
  protected readonly pagina = signal(1);
  protected readonly pestana = signal<Pestana>('pendientes');
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly subtitulo = computed(() =>
    this.pestana() === 'respondidos'
      ? 'Mensajes respondidos, del más reciente al más antiguo.'
      : 'Mensajes de los clientes, del más antiguo al más reciente.',
  );

  protected readonly rango = computed(() => {
    const d = this.datos();
    if (d === null || d.total === 0) {
      return '';
    }
    const inicio = (d.pagina - 1) * d.tamano + 1;
    const fin = Math.min(d.pagina * d.tamano, d.total);
    const orden =
      this.pestana() === 'respondidos' ? 'más recientes primero' : 'más antiguos primero';
    return `Mostrando ${inicio}–${fin} de ${d.total} · ${orden}`;
  });

  /** Estado de la navegación al mensaje abierto: la URL de esta bandeja con su pestaña y página. */
  protected readonly estadoAbrir = computed(() => ({
    volverA: this.router.serializeUrl(
      this.router.createUrlTree([RUTA_MENSAJES_ADMIN], {
        queryParams: {
          ...(this.pestana() === 'respondidos' ? { estado: 'respondidos' } : {}),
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
      this.pestana.set(params.get('estado') === 'respondidos' ? 'respondidos' : 'pendientes');
      void this.cargar();
    });
  }

  protected rutaMensaje(id: string): string {
    return rutaMensajeAdmin(id);
  }

  /**
   * Parte un texto en tramos de texto normal y palabras largas. Las normales siguen como texto
   * (con sus espacios, para que el nombre accesible se lea completo y el recorte a dos líneas
   * ponga «…» al final); solo la palabra más ancha que la columna va aparte, para recortarse con
   * «…» sin partirse.
   */
  protected partes(texto: string | null): { texto: string; larga: boolean }[] {
    const partes: { texto: string; larga: boolean }[] = [];
    let normal = '';
    (texto ?? '')
      .split(/\s+/)
      .filter((p) => p !== '')
      .forEach((palabra, i) => {
        const espacio = i > 0 ? ' ' : '';
        if (palabra.length >= PALABRA_LARGA) {
          if (normal + espacio !== '') {
            partes.push({ texto: normal + espacio, larga: false });
          }
          partes.push({ texto: palabra, larga: true });
          normal = '';
        } else {
          normal += espacio + palabra;
        }
      });
    if (normal !== '') {
      partes.push({ texto: normal, larga: false });
    }
    return partes;
  }

  protected fecha(iso: string): string {
    return textoFechaHoraCorta(iso);
  }

  protected async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const datos = await this.api.bandeja(ESTADO_DE[this.pestana()], this.pagina());
      if (solicitud !== this.solicitud) {
        return;
      }
      if (datos.elementos.length === 0 && datos.total > 0 && this.pagina() > 1) {
        // Una página fuera de rango (p. ej. tras responder el último de la página): a la primera.
        this.irAPagina(1);
        return;
      }
      this.datos.set(datos);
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
    this.irAPagina(pagina);
  }

  private irAPagina(pagina: number): void {
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { pagina: pagina > 1 ? pagina : null },
      queryParamsHandling: 'merge',
      replaceUrl: pagina === 1,
    });
  }

  /** Cambiar de pestaña vuelve a la página 1 y lleva el foco a la lista. */
  protected cambiarPestana(valor: Pestana): void {
    if (valor === this.pestana()) {
      return;
    }
    this.enfocarAlCargar = true;
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { estado: valor === 'respondidos' ? 'respondidos' : null, pagina: null },
      queryParamsHandling: 'merge',
    });
  }
}
