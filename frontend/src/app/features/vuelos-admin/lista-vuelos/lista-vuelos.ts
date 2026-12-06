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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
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
  ResultadoDialogoFuerzaMayor,
} from '../dialogo-fuerza-mayor/dialogo-fuerza-mayor';
import { ResultadoFuerzaMayor } from '../../../core/modelos/fuerza-mayor';
import { PaginadorNumerado } from '../../../compartido/paginador-numerado/paginador-numerado';
import { mensajeDeError } from '../../../core/errores/error-api';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../../core/formularios/adaptador-fecha';
import { paginaCorregida } from '../../../core/paginacion/pagina-corregida';
import { mostrarAvisosDeSesion } from '../../../core/sesion/avisos-sesion';
import { fechaAIso } from '../../../core/formularios/validadores';
import { fechaValida, ParametrosUrl } from '../../../core/vuelos/criterios-url';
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
  RUTA_VUELOS_ADMIN,
  rutaEditarVuelo,
  rutaFichaVuelo,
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

type ClaveFiltro = 'estado' | 'tipo' | 'idOrigen' | 'idDestino' | 'fechas' | 'codigo';

export const MENSAJE_CODIGO = 'El código del vuelo es un número entero positivo.';

/** Código escrito: entero de 1 a 999.999.999, o `null` si no lo es. */
function codigoDeTexto(texto: string | null): number | null {
  if (texto === null || !/^\d{1,9}$/.test(texto)) return null;
  const n = Number(texto);
  return n >= 1 ? n : null;
}

const ID_CIUDAD = /^[\w-]{1,64}$/;

/** `AAAA-MM-DD` a `Date` local. */
function fechaIsoADate(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
}

/**
 * Filtros y página a partir de la URL de `/admin/vuelos`. Todo valor que no sea válido se
 * ignora; si la fecha final queda antes de la inicial, se descarta la final.
 */
export function estadoListaDeUrl(params: ParametrosUrl): {
  filtros: FiltrosVuelos;
  pagina: number;
} {
  const estado = params.get('estado');
  const tipo = params.get('tipo');
  const origen = params.get('origen');
  const destino = params.get('destino');
  const desde = fechaValida(params.get('desde')) || null;
  let hasta = fechaValida(params.get('hasta')) || null;
  if (desde !== null && hasta !== null && hasta < desde) {
    hasta = null;
  }
  const codigo = codigoDeTexto(params.get('codigo'));
  const pagina = params.get('pagina');
  const numero = pagina !== null && /^\d{1,7}$/.test(pagina) ? Number(pagina) : 1;
  return {
    filtros: {
      estado: ESTADOS.find((e) => e.valor === estado)?.valor ?? null,
      tipo: TIPOS.find((t) => t.valor === tipo)?.valor ?? null,
      idOrigen: origen !== null && ID_CIUDAD.test(origen) ? origen : null,
      idDestino: destino !== null && ID_CIUDAD.test(destino) ? destino : null,
      fechaDesde: desde,
      fechaHasta: hasta,
      codigo,
    },
    pagina: numero >= 1 ? numero : 1,
  };
}

/** Parámetros de la URL de `/admin/vuelos`: solo los filtros activos y la página si no es la 1. */
export function parametrosDeLista(f: FiltrosVuelos, pagina: number): Record<string, string> {
  const salida: Record<string, string> = {};
  if (f.estado) salida['estado'] = f.estado;
  if (f.tipo) salida['tipo'] = f.tipo;
  if (f.idOrigen) salida['origen'] = f.idOrigen;
  if (f.idDestino) salida['destino'] = f.idDestino;
  if (f.fechaDesde) salida['desde'] = f.fechaDesde;
  if (f.fechaHasta) salida['hasta'] = f.fechaHasta;
  if (f.codigo !== null) salida['codigo'] = String(f.codigo);
  if (pagina > 1) salida['pagina'] = String(pagina);
  return salida;
}

const plural = (n: number, singular: string, plural: string): string =>
  `${n} ${n === 1 ? singular : plural}`;

/**
 * Aviso de resultado de la cancelación por fuerza mayor: con ventana,
 * a cuántos compradores se avisó para que elijan; sin ventana, cuántas compras se reembolsaron. En
 * ambos casos, las reservas sin pagar canceladas. Va después del título en negrita.
 */
export function textoResultadoFuerzaMayor(r: ResultadoFuerzaMayor): string {
  const frases: string[] = [];
  if (r.sinVentana) {
    if (r.reservasReembolsadas > 0) {
      frases.push(`reembolsamos ${plural(r.reservasReembolsadas, 'compra', 'compras')}`);
    }
  } else if (r.compradoresAvisados > 0) {
    frases.push(
      `avisamos a ${plural(r.compradoresAvisados, 'comprador', 'compradores')} para que elijan la solución`,
    );
  }
  if (r.reservasSinPagarCanceladas > 0) {
    frases.push(
      `cancelamos ${plural(r.reservasSinPagarCanceladas, 'reserva sin pagar', 'reservas sin pagar')}`,
    );
  }
  if (frases.length === 0) {
    return '';
  }
  const texto = frases.join(' y ');
  return `${texto[0].toUpperCase()}${texto.slice(1)}.`;
}

/** `AAAA-MM-DD` pasa a `dd/mm/aaaa`. */
function fechaLegible(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/**
 * Lista de vuelos del administrador (vistas LV-V1 a LV-V3 y LV-V6): tabla en escritorio y tarjetas
 * en móvil, filtros que se aplican con «Aplicar filtros», chips de filtros activos, estado
 * vacío y paginador numerado. El menú de cada fila depende del estado y de las ventas: «Editar vuelo» solo en un
 * PROGRAMADO sin ventas; con ventas, sin «Editar vuelo»; y «Ver detalle» siempre.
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
  private readonly ruta = inject(ActivatedRoute);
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
    codigo: new FormControl('', { nonNullable: true }),
  });

  protected readonly ciudades = signal<Ciudad[]>([]);
  protected readonly filtros = signal<FiltrosVuelos>({ ...FILTROS_VACIOS });
  protected readonly pagina = signal(1);
  protected readonly datos = signal<PaginaVuelos | null>(null);
  protected readonly cargando = signal(false);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly panelAbierto = signal(false);
  protected readonly errorFechas = signal<string | null>(null);
  protected readonly errorCodigo = signal<string | null>(null);
  /** Código del vuelo cuyo menú de acciones está abierto (se resalta su fila). */
  protected readonly menuAbierto = signal<number | null>(null);
  /** Resultado de la última cancelación (HU11-V3) y la fila que se resalta. */
  protected readonly cancelado = signal<VueloCancelado | null>(null);
  protected readonly resaltado = signal<number | null>(null);
  /** Resultado de la última cancelación por fuerza mayor (HU-12). */
  protected readonly canceladoFuerzaMayor = signal<ResultadoFuerzaMayor | null>(null);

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
    if (f.codigo !== null) {
      lista.push({ clave: 'codigo', texto: `Código: ${f.codigo}` });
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

  /** Estado de la navegación hacia la ficha: esta página con sus filtros. */
  protected readonly estadoFicha = computed(() => ({
    volverA: this.router.serializeUrl(
      this.router.createUrlTree([RUTA_VUELOS_ADMIN], {
        queryParams: parametrosDeLista(this.filtros(), this.pagina()),
      }),
    ),
  }));

  private solicitud = 0;
  /** Tras paginar, el foco va al título de la lista cuando termina la carga. */
  private enfocarAlCargar = false;

  constructor() {
    // Tras activar la cuenta, el administrador llega aquí: aviso de una sola vez.
    mostrarAvisosDeSesion();
    void this.cargarCiudades();
    // Filtros y página viven en la URL: Atrás y recargar los conservan. Cada cambio recarga.
    this.ruta.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const { filtros, pagina } = estadoListaDeUrl(params);
      this.filtros.set(filtros);
      this.pagina.set(pagina);
      this.formulario.setValue({
        estado: filtros.estado ?? '',
        tipo: filtros.tipo ?? '',
        idOrigen: filtros.idOrigen ?? '',
        idDestino: filtros.idDestino ?? '',
        fechaDesde: filtros.fechaDesde ? fechaIsoADate(filtros.fechaDesde) : null,
        fechaHasta: filtros.fechaHasta ? fechaIsoADate(filtros.fechaHasta) : null,
        codigo: filtros.codigo === null ? '' : String(filtros.codigo),
      });
      void this.cargar();
    });
  }

  /**
   * Navega con los filtros y la página dados. Si la URL no cambiaría (p. ej. «Aplicar» con los
   * mismos filtros), el router no emite y no habría consulta: se vuelve a consultar a mano.
   */
  private navegar(filtros: FiltrosVuelos, pagina: number): Promise<boolean> {
    const nuevos = parametrosDeLista(filtros, pagina);
    const actuales = parametrosDeLista(this.filtros(), this.pagina());
    if (JSON.stringify(nuevos) === JSON.stringify(actuales)) {
      return this.cargar().then(() => true);
    }
    return this.router.navigate([], { relativeTo: this.ruta, queryParams: nuevos });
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
    const textoCodigo = v.codigo.trim();
    const codigo = codigoDeTexto(textoCodigo);
    const fechasMal = desde !== null && hasta !== null && hasta < desde;
    const codigoMal = textoCodigo !== '' && codigo === null;
    this.errorFechas.set(fechasMal ? MENSAJE_FECHAS : null);
    this.errorCodigo.set(codigoMal ? MENSAJE_CODIGO : null);
    if (fechasMal || codigoMal) {
      return;
    }
    this.panelAbierto.set(false);
    void this.navegar(
      {
        estado: v.estado || null,
        tipo: v.tipo || null,
        idOrigen: v.idOrigen || null,
        idDestino: v.idDestino || null,
        fechaDesde: desde,
        fechaHasta: hasta,
        codigo,
      },
      1,
    );
  }

  protected limpiar(): void {
    this.formulario.reset();
    this.errorFechas.set(null);
    this.errorCodigo.set(null);
    this.panelAbierto.set(false);
    void this.navegar({ ...FILTROS_VACIOS }, 1);
  }

  protected quitar(clave: ClaveFiltro): void {
    const actual = { ...this.filtros() };
    if (clave === 'fechas') {
      actual.fechaDesde = null;
      actual.fechaHasta = null;
    } else if (clave === 'codigo') {
      actual.codigo = null;
    } else {
      actual[clave] = null;
    }
    void this.navegar(actual, 1);
  }

  protected cambiarPagina(pagina: number): void {
    this.enfocarAlCargar = true;
    void this.navegar(this.filtros(), pagina);
  }

  protected async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    let corrigiendo = false;
    this.cargando.set(true);
    this.errorCarga.set(null);
    try {
      const pagina = await this.api.listar(this.filtros(), this.pagina());
      if (solicitud === this.solicitud) {
        const corregida = paginaCorregida(this.pagina(), pagina.total, pagina.tamano);
        if (corregida !== null) {
          // La página no existe: no se pinta y la URL pasa a la última, sin dejar rastro en Atrás.
          corrigiendo = true;
          void this.router.navigate([], {
            relativeTo: this.ruta,
            queryParams: parametrosDeLista(this.filtros(), corregida),
            replaceUrl: true,
          });
        } else {
          this.datos.set(pagina);
        }
      }
    } catch (err) {
      if (solicitud === this.solicitud) {
        this.errorCarga.set(mensajeDeError(err));
      }
    } finally {
      if (solicitud === this.solicitud && !corrigiendo) {
        this.cargando.set(false);
        if (this.enfocarAlCargar) {
          this.enfocarAlCargar = false;
          this.titulo()?.nativeElement.focus();
        }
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
          this.canceladoFuerzaMayor.set(null);
          this.resaltado.set(null);
          void this.cargar();
          return;
        }
        this.canceladoFuerzaMayor.set(null);
        this.cancelado.set(resultado);
        this.resaltado.set(resultado.codigo);
        void this.cargar().then(() =>
          afterNextRender(() => this.avisoResultado()?.nativeElement.focus(), {
            injector: this.injector,
          }),
        );
      });
  }

  /**
   * `HU11-V2`: un solo diálogo con los conteos y el motivo. Al cancelar, la lista muestra el aviso
   * de resultado y se recarga (sin navegar); si quedó desactualizada, solo se recarga.
   */
  protected cancelarPorFuerzaMayor(fila: FilaVuelo): void {
    this.dialogo
      .open<DialogoFuerzaMayor, DatosDialogoFuerzaMayor, ResultadoDialogoFuerzaMayor>(
        DialogoFuerzaMayor,
        { data: { fila }, width: '560px', maxWidth: '95vw', restoreFocus: false },
      )
      .afterClosed()
      .subscribe((resultado) => {
        if (resultado === undefined) {
          // El menú que abrió el diálogo ya no existe: el foco vuelve al botón de la fila.
          this.anfitrion.nativeElement
            .querySelector<HTMLElement>(`[aria-label="Acciones del vuelo ${fila.codigo}"]`)
            ?.focus();
          return;
        }
        if (resultado === 'recargar') {
          this.cancelado.set(null);
          this.canceladoFuerzaMayor.set(null);
          this.resaltado.set(null);
          void this.cargar();
          return;
        }
        this.cancelado.set(null);
        this.canceladoFuerzaMayor.set(resultado);
        this.resaltado.set(resultado.codigo);
        void this.cargar().then(() =>
          afterNextRender(() => this.avisoResultado()?.nativeElement.focus(), {
            injector: this.injector,
          }),
        );
      });
  }

  protected textoFuerzaMayor(r: ResultadoFuerzaMayor): string {
    return textoResultadoFuerzaMayor(r);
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

  protected trackFila(_: number, fila: FilaVuelo): number {
    return fila.codigo;
  }
}
