import { DatePipe } from '@angular/common';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { PaginadorNumerado } from '../../../compartido/paginador-numerado/paginador-numerado';
import { BilleteraApiService } from '../../../core/billetera/billetera-api.service';
import { mensajeDeError } from '../../../core/errores/error-api';
import {
  datoTarjeta,
  Movimiento,
  PaginaMovimientos,
  pesosDeCadena,
  Tarjeta,
  TipoMovimiento,
} from '../../../core/modelos/billetera';
import { RUTA_BILLETERA, rutaDetalleReserva, rutaRecargar } from '../../../core/rutas';

export const TIPOS_MOVIMIENTO: TipoMovimiento[] = ['RECARGA', 'PAGO', 'REINTEGRO'];

/** Opciones del filtro, en el orden del mockup. */
const FILTROS: { valor: TipoMovimiento | 'TODOS'; texto: string }[] = [
  { valor: 'TODOS', texto: 'Todos' },
  { valor: 'RECARGA', texto: 'Recargas' },
  { valor: 'PAGO', texto: 'Pagos' },
  { valor: 'REINTEGRO', texto: 'Reintegros' },
];

/** Cómo se nombra cada tipo en el contador y en el estado vacío del filtro. */
const NOMBRES: Record<TipoMovimiento | 'TODOS', { uno: string; varios: string }> = {
  TODOS: { uno: 'movimiento', varios: 'movimientos' },
  RECARGA: { uno: 'recarga', varios: 'recargas' },
  PAGO: { uno: 'pago', varios: 'pagos' },
  REINTEGRO: { uno: 'reintegro', varios: 'reintegros' },
};

/** Insignia de movimiento (neutra, con icono): el signo del monto distingue entradas de salidas. */
const INSIGNIAS: Record<TipoMovimiento, { texto: string; icono: string }> = {
  RECARGA: { texto: 'Recarga', icono: 'add' },
  PAGO: { texto: 'Pago', icono: 'north_east' },
  REINTEGRO: { texto: 'Reintegro', icono: 'undo' },
};

/**
 * Movimientos de la tarjeta elegida (HU-22, `HU22-V1` a `V5`): filtro por tipo, contador, tabla en
 * escritorio o lista de tarjetas en móvil, y el paginador de 10 en 10. El tipo y la página los
 * decide la URL (la pantalla padre); este componente los recibe y avisa cuando cambian. El detalle
 * de PAGO y REINTEGRO es solo texto: el enlace al viaje lo agrega la 018 (clarificación 3).
 */
@Component({
  selector: 'app-movimientos-tarjeta',
  imports: [
    DatePipe,
    RouterLink,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatIcon,
    MatProgressBar,
    Aviso,
    PaginadorNumerado,
  ],
  templateUrl: './movimientos-tarjeta.html',
  styleUrl: './movimientos-tarjeta.scss',
})
export class MovimientosTarjeta {
  private readonly api = inject(BilleteraApiService);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');

  readonly tarjeta = input.required<Tarjeta>();
  /** Filtro de la URL (null: todos) */
  readonly tipo = input<TipoMovimiento | null>(null);
  readonly pagina = input(1);
  readonly cambioTipo = output<TipoMovimiento | null>();
  readonly cambioPagina = output<number>();

  protected readonly filtros = FILTROS;
  protected readonly datos = signal<PaginaMovimientos | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);

  private readonly idTarjeta = computed(() => this.tarjeta().id);
  protected readonly dato = computed(() => datoTarjeta(this.tarjeta()));
  protected readonly rutaRecarga = computed(() => rutaRecargar(this.idTarjeta()));
  /** El detalle vuelve a la billetera (`history.state.volverA`). */
  protected readonly estadoVolver = { volverA: RUTA_BILLETERA };
  protected readonly rutaDetalle = rutaDetalleReserva;
  protected readonly filtroActual = computed(() => this.tipo() ?? 'TODOS');

  /** «Mostrando 1–10 de 23 movimientos» (o «recargas», «pagos», «reintegros» según el filtro). */
  protected readonly contador = computed(() => {
    const d = this.datos();
    if (d === null || d.total === 0) {
      return '';
    }
    const inicio = (d.pagina - 1) * d.tamano + 1;
    const fin = Math.min(d.pagina * d.tamano, d.total);
    const nombre = NOMBRES[this.filtroActual()];
    return `Mostrando ${inicio}–${fin} de ${d.total} ${d.total === 1 ? nombre.uno : nombre.varios}`;
  });
  /** «No hay recargas en esta tarjeta.» */
  protected readonly sinResultados = computed(
    () => `No hay ${NOMBRES[this.filtroActual()].varios} en esta tarjeta.`,
  );

  private solicitud = 0;
  private enfocarAlCargar = false;

  constructor() {
    effect(() => {
      const id = this.idTarjeta();
      const tipo = this.tipo();
      const pagina = this.pagina();
      untracked(() => void this.cargar(id, tipo, pagina));
    });
  }

  protected reintentar(): void {
    void this.cargar(this.idTarjeta(), this.tipo(), this.pagina());
  }

  private async cargar(id: string, tipo: TipoMovimiento | null, pagina: number): Promise<void> {
    const solicitud = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const datos = await this.api.movimientos(id, pagina, tipo);
      if (solicitud !== this.solicitud) {
        return;
      }
      // Una página que ya no existe (p. ej. tras filtrar): se vuelve a la primera.
      if (datos.elementos.length === 0 && datos.total > 0 && pagina > 1) {
        this.cambioPagina.emit(1);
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
          this.titulo()?.nativeElement.focus();
        }
      }
    }
  }

  protected alCambiarFiltro(valor: TipoMovimiento | 'TODOS'): void {
    const nuevo = valor === 'TODOS' ? null : valor;
    if (nuevo !== this.tipo()) {
      this.cambioTipo.emit(nuevo);
    }
  }

  protected alCambiarPagina(pagina: number): void {
    this.enfocarAlCargar = true;
    this.cambioPagina.emit(pagina);
  }

  protected insignia(m: Movimiento): { texto: string; icono: string } {
    return INSIGNIAS[m.tipo];
  }

  /** «+ $ 300.000» en RECARGA y REINTEGRO; «− $ 215.000» en PAGO. El signo, no el color. */
  protected monto(m: Movimiento): string {
    return `${m.tipo === 'PAGO' ? '−' : '+'} ${pesosDeCadena(m.monto)}`;
  }

  protected saldoDespues(m: Movimiento): string {
    return pesosDeCadena(m.saldoPosterior);
  }
}
