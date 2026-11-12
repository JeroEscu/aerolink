import { BreakpointObserver } from '@angular/cdk/layout';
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
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatChipRemove, MatChipRow, MatChipSet } from '@angular/material/chips';
import { DateAdapter, MAT_DATE_FORMATS, MAT_DATE_LOCALE } from '@angular/material/core';
import {
  MatDatepicker,
  MatDatepickerInput,
  MatDatepickerToggle,
} from '@angular/material/datepicker';
import { MatFormField, MatPrefix } from '@angular/material/form-field';
import { MatDialog } from '@angular/material/dialog';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatOption, MatSelect } from '@angular/material/select';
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
import { Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { Aviso } from '../../../compartido/aviso/aviso';
import { InsigniaVuelo } from '../../../compartido/insignia-vuelo/insignia-vuelo';
import {
  DatosDialogoCancelarVuelo,
  DialogoCancelarVuelo,
  ResultadoCancelarVuelo,
} from '../dialogo-cancelar-vuelo/dialogo-cancelar-vuelo';
import {
  DatosDialogoCrearPromocion,
  DialogoCrearPromocion,
} from '../dialogo-crear-promocion/dialogo-crear-promocion';
import {
  DatosDialogoFuerzaMayor,
  DialogoFuerzaMayor,
} from '../dialogo-fuerza-mayor/dialogo-fuerza-mayor';
import { PaginadorNumerado } from '../../../compartido/paginador-numerado/paginador-numerado';
import { mensajeDeError } from '../../../core/errores/error-api';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../../core/formularios/adaptador-fecha';
import { mostrarAvisosDeSesion } from '../../../core/sesion/avisos-sesion';
import { fechaAIso } from '../../../core/formularios/validadores';
import {
  Ciudad,
  EstadoVuelo,
  FILTROS_VACIOS,
  FiltrosVuelos,
  FilaVuelo,
  formatoPesos,
  PaginaVuelos,
  TipoVuelo,
  VueloCancelado,
} from '../../../core/modelos/vuelo';
import { PromocionCreada } from '../../../core/modelos/promocion';
import {
  RUTA_PROGRAMAR_VUELO,
  rutaEditarVuelo,
  rutaFichaVuelo,
  rutaFuerzaMayorVuelo,
  rutaPromocionesVuelo,
} from '../../../core/rutas';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';

export const MENSAJE_FECHAS = 'La fecha final no puede ser anterior a la inicial.';

const ESTADOS: { valor: EstadoVuelo; nombre: string }[] = [
  { valor: 'PROGRAMADO', nombre: 'Programado' },
  { valor: 'REALIZADO', nombre: 'Realizado' },
  { valor: 'CANCELADO', nombre: 'Cancelado' },
];

const TIPOS: { valor: TipoVuelo; nombre: string }[] = [
  { valor: 'NACIONAL', nombre: 'Nacional' },
  { valor: 'INTERNACIONAL', nombre: 'Internacional' },
];

type ClaveFiltro = 'estado' | 'tipo' | 'idOrigen' | 'idDestino' | 'fechas';

/** `AAAA-MM-DD` pasa a `dd/mm/aaaa`. */
function fechaLegible(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/**
 * Lista de vuelos del administrador (U7, LV-V1 a LV-V3 y LV-V6): tabla en escritorio y tarjetas
 * en móvil, filtros que se aplican con «Aplicar filtros», chips de filtros activos, estado
 * vacío y paginador numerado. El menú de cada fila depende del estado y de las ventas (008): «Editar vuelo» y «Asignar puerta» en
 * un PROGRAMADO sin ventas, solo «Asignar puerta» con ventas, y «Ver detalle» siempre.
 */
@Component({
  selector: 'app-lista-vuelos',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatCell,
    MatCellDef,
    MatChipRemove,
    MatChipRow,
    MatChipSet,
    MatColumnDef,
    MatDatepicker,
    MatDatepickerInput,
    MatDatepickerToggle,
    MatDivider,
    MatFormField,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatIconButton,
    MatInput,
    MatMenu,
    MatMenuContent,
    MatMenuItem,
    MatMenuTrigger,
    MatOption,
    MatPrefix,
    MatProgressBar,
    MatRow,
    MatRowDef,
    MatSelect,
    MatTable,
    Aviso,
    InsigniaVuelo,
    PaginadorNumerado,
  ],
  providers: [
    { provide: MAT_DATE_LOCALE, useValue: 'es-CO' },
    { provide: DateAdapter, useClass: AdaptadorFecha },
    { provide: MAT_DATE_FORMATS, useValue: FORMATOS_FECHA },
  ],
  templateUrl: './lista-vuelos.html',
  styleUrl: './lista-vuelos.scss',
})
export class ListaVuelos {
  private readonly api = inject(VuelosApiService);
  private readonly dialogo = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('listado');
  private readonly avisoResultado = viewChild<ElementRef<HTMLElement>>('resultado');

  protected readonly rutaProgramar = RUTA_PROGRAMAR_VUELO;
  protected readonly estados = ESTADOS;
  protected readonly tipos = TIPOS;
  protected readonly columnas = [
    'codigo',
    'ruta',
    'salida',
    'estado',
    'costos',
    'puerta',
    'cupos',
    'promocion',
    'acciones',
  ];

  protected readonly formulario = new FormGroup({
    estado: new FormControl<EstadoVuelo | ''>('', { nonNullable: true }),
    tipo: new FormControl<TipoVuelo | ''>('', { nonNullable: true }),
    idOrigen: new FormControl('', { nonNullable: true }),
    idDestino: new FormControl('', { nonNullable: true }),
    fechaDesde: new FormControl<Date | null>(null),
    fechaHasta: new FormControl<Date | null>(null),
  });

  protected readonly ciudades = signal<Ciudad[]>([]);
  protected readonly filtros = signal<FiltrosVuelos>({ ...FILTROS_VACIOS });
  protected readonly pagina = signal(1);
  protected readonly datos = signal<PaginaVuelos | null>(null);
  protected readonly cargando = signal(false);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly panelAbierto = signal(false);
  protected readonly errorFechas = signal<string | null>(null);
  /** Código del vuelo cuyo menú de acciones está abierto (se resalta su fila). */
  protected readonly menuAbierto = signal<number | null>(null);
  /** Resultado de la última cancelación (HU11-V3) y la fila que se resalta. */
  protected readonly cancelado = signal<VueloCancelado | null>(null);
  protected readonly resaltado = signal<number | null>(null);

  /** Menos de 1024 px: tarjetas en vez de tabla (desde 1024 px la tabla cabe incluso en el peor caso). */
  protected readonly movil = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 1023.98px)')
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  /** Filtros aplicados, uno por chip (las dos fechas forman un solo chip). */
  protected readonly chips = computed(() => {
    const f = this.filtros();
    const lista: { clave: ClaveFiltro; texto: string }[] = [];
    if (f.estado) {
      lista.push({
        clave: 'estado',
        texto: `Estado: ${ESTADOS.find((e) => e.valor === f.estado)?.nombre ?? f.estado}`,
      });
    }
    if (f.tipo) {
      lista.push({
        clave: 'tipo',
        texto: `Tipo: ${TIPOS.find((t) => t.valor === f.tipo)?.nombre ?? f.tipo}`,
      });
    }
    if (f.idOrigen) {
      lista.push({ clave: 'idOrigen', texto: `Origen: ${this.nombreCiudad(f.idOrigen)}` });
    }
    if (f.idDestino) {
      lista.push({ clave: 'idDestino', texto: `Destino: ${this.nombreCiudad(f.idDestino)}` });
    }
    if (f.fechaDesde || f.fechaHasta) {
      const desde = f.fechaDesde ? fechaLegible(f.fechaDesde) : null;
      const hasta = f.fechaHasta ? fechaLegible(f.fechaHasta) : null;
      const texto =
        desde && hasta
          ? `Fechas: ${desde} – ${hasta}`
          : desde
            ? `Desde: ${desde}`
            : `Hasta: ${hasta}`;
      lista.push({ clave: 'fechas', texto });
    }
    return lista;
  });

  protected readonly rango = computed(() => {
    const d = this.datos();
    if (d === null) {
      return '';
    }
    if (d.total === 0) {
      return '0 vuelos';
    }
    const inicio = (d.pagina - 1) * d.tamano + 1;
    const fin = Math.min(d.pagina * d.tamano, d.total);
    return `Mostrando ${inicio}–${fin} de ${d.total} ${d.total === 1 ? 'vuelo' : 'vuelos'}`;
  });

  private solicitud = 0;

  constructor() {
    // Tras activar la cuenta, el administrador llega aquí: aviso de una sola vez (HU-7.1).
    mostrarAvisosDeSesion();
    void this.cargarCiudades();
    void this.cargar();
  }

  private async cargarCiudades(): Promise<void> {
    try {
      this.ciudades.set(await this.api.ciudades());
    } catch {
      // Sin catálogo, los filtros de ciudad quedan vacíos; la lista funciona igual.
    }
  }

  private nombreCiudad(id: string): string {
    return this.ciudades().find((c) => c.id === id)?.nombre ?? 'Ciudad';
  }

  protected alternarPanel(): void {
    this.panelAbierto.update((abierto) => !abierto);
  }

  protected aplicar(): void {
    const v = this.formulario.getRawValue();
    const desde = v.fechaDesde instanceof Date ? fechaAIso(v.fechaDesde) : null;
    const hasta = v.fechaHasta instanceof Date ? fechaAIso(v.fechaHasta) : null;
    if (desde !== null && hasta !== null && hasta < desde) {
      this.errorFechas.set(MENSAJE_FECHAS);
      return;
    }
    this.errorFechas.set(null);
    this.filtros.set({
      estado: v.estado || null,
      tipo: v.tipo || null,
      idOrigen: v.idOrigen || null,
      idDestino: v.idDestino || null,
      fechaDesde: desde,
      fechaHasta: hasta,
    });
    this.pagina.set(1);
    this.panelAbierto.set(false);
    void this.cargar();
  }

  protected limpiar(): void {
    this.formulario.reset();
    this.errorFechas.set(null);
    this.filtros.set({ ...FILTROS_VACIOS });
    this.pagina.set(1);
    this.panelAbierto.set(false);
    void this.cargar();
  }

  protected quitar(clave: ClaveFiltro): void {
    const actual = { ...this.filtros() };
    if (clave === 'fechas') {
      actual.fechaDesde = null;
      actual.fechaHasta = null;
      this.formulario.patchValue({ fechaDesde: null, fechaHasta: null });
    } else {
      actual[clave] = null;
      this.formulario.patchValue({ [clave]: '' });
    }
    this.filtros.set(actual);
    this.pagina.set(1);
    void this.cargar();
  }

  protected cambiarPagina(pagina: number): void {
    this.pagina.set(pagina);
    void this.cargar().then(() => this.titulo()?.nativeElement.focus());
  }

  protected async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    this.cargando.set(true);
    this.errorCarga.set(null);
    try {
      const pagina = await this.api.listar(this.filtros(), this.pagina());
      if (solicitud === this.solicitud) {
        this.datos.set(pagina);
      }
    } catch (err) {
      if (solicitud === this.solicitud) {
        this.errorCarga.set(mensajeDeError(err));
      }
    } finally {
      if (solicitud === this.solicitud) {
        this.cargando.set(false);
      }
    }
  }

  /** `HU11-V1`: confirma y cancela un vuelo sin ventas. */
  protected cancelarVuelo(fila: FilaVuelo): void {
    this.dialogo
      .open<DialogoCancelarVuelo, DatosDialogoCancelarVuelo, ResultadoCancelarVuelo>(
        DialogoCancelarVuelo,
        { data: { fila }, width: '560px', maxWidth: '95vw', restoreFocus: false },
      )
      .afterClosed()
      .subscribe((resultado) => {
        if (resultado === undefined) {
          return;
        }
        if (resultado === 'recargar') {
          this.cancelado.set(null);
          this.resaltado.set(null);
          void this.cargar();
          return;
        }
        this.cancelado.set(resultado);
        this.resaltado.set(resultado.codigo);
        void this.cargar().then(() =>
          afterNextRender(() => this.avisoResultado()?.nativeElement.focus(), {
            injector: this.injector,
          }),
        );
      });
  }

  /** `HU11-V2`: muestra los conteos; «Cancelar por fuerza mayor» lleva a la pantalla de resoluciones. */
  protected cancelarPorFuerzaMayor(fila: FilaVuelo): void {
    this.dialogo
      .open<DialogoFuerzaMayor, DatosDialogoFuerzaMayor, number>(DialogoFuerzaMayor, {
        data: { fila },
        width: '560px',
        maxWidth: '95vw',
      })
      .afterClosed()
      .subscribe((codigo) => {
        if (typeof codigo === 'number') {
          void this.router.navigate([rutaFuerzaMayorVuelo(codigo)]);
        }
      });
  }

  /** `HU13-V1`: abre el diálogo; al crear, lleva a la página de promociones con el resultado. */
  protected crearPromocion(fila: FilaVuelo): void {
    this.dialogo
      .open<DialogoCrearPromocion, DatosDialogoCrearPromocion, PromocionCreada>(
        DialogoCrearPromocion,
        { data: { codigo: fila.codigo }, width: '560px', maxWidth: '95vw', restoreFocus: false },
      )
      .afterClosed()
      .subscribe((creada) => {
        if (creada === undefined) {
          // El menú que abrió el diálogo ya no existe: el foco vuelve al botón de la fila.
          this.anfitrion.nativeElement
            .querySelector<HTMLElement>(`[aria-label="Acciones del vuelo ${fila.codigo}"]`)
            ?.focus();
          return;
        }
        void this.router.navigate([rutaPromocionesVuelo(fila.codigo)], { state: { creada } });
      });
  }

  protected pesos(valor: number): string {
    return formatoPesos(valor);
  }

  protected editar(codigo: number): string {
    return rutaEditarVuelo(codigo);
  }

  protected promociones(codigo: number): string {
    return rutaPromocionesVuelo(codigo);
  }

  protected ficha(codigo: number): string {
    return rutaFichaVuelo(codigo);
  }

  /** «Por asignar» solo si el vuelo está PROGRAMADO sin puerta; «—» en los demás sin puerta. */
  protected puerta(fila: FilaVuelo): string | null {
    if (fila.puerta !== null) {
      return fila.puerta;
    }
    return fila.estado === 'PROGRAMADO' ? 'Por asignar' : null;
  }

  protected trackFila(_: number, fila: FilaVuelo): number {
    return fila.codigo;
  }
}
