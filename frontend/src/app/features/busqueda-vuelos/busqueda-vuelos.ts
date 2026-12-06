import { Location } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { DateAdapter, MAT_DATE_FORMATS, MAT_DATE_LOCALE } from '@angular/material/core';
import {
  MatDatepicker,
  MatDatepickerInput,
  MatDatepickerToggle,
} from '@angular/material/datepicker';
import { MatError, MatFormField, MatPrefix, MatSuffix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AbrirCalendario } from '../../compartido/abrir-calendario/abrir-calendario';
import { Aviso } from '../../compartido/aviso/aviso';
import {
  AvisoRecomendaciones,
  VarianteAvisoRecomendaciones,
} from '../../compartido/aviso-recomendaciones/aviso-recomendaciones';
import { SelectorRuta } from '../../compartido/selector-ruta/selector-ruta';
import { TarjetaRecomendacion } from '../../compartido/tarjeta-recomendacion/tarjeta-recomendacion';
import { erroresDeCampo, mensajeDeError } from '../../core/errores/error-api';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../core/formularios/adaptador-fecha';
import { fechaAIso } from '../../core/formularios/validadores';
import {
  CRITERIOS_VACIOS,
  CriteriosBusqueda,
  FiltrosAplicados,
  MAX_PASAJEROS_BUSQUEDA,
  OrdenBusqueda,
  PaginaBusqueda,
} from '../../core/modelos/busqueda';
import { VueloRecomendado } from '../../core/modelos/recomendacion';
import { Ciudad } from '../../core/modelos/vuelo';
import { RecomendacionesApiService } from '../../core/recomendaciones/recomendaciones-api.service';
import { esperarMinimo, irAResultados } from '../../core/navegacion/ir-a-resultados';
import { paginaCorregida } from '../../core/paginacion/pagina-corregida';
import { RUTA_BUSCAR_VUELOS, RUTA_RECOMENDACIONES } from '../../core/rutas';
import { SesionService } from '../../core/sesion/sesion.service';
import { BusquedaApiService } from '../../core/vuelos/busqueda-api.service';
import { esModoViaje } from '../../core/vuelos/modo-viaje-url';
import { estadoDeUrl, EstadoUrl, parametrosDeUrl } from '../../core/vuelos/criterios-url';
import {
  conIdaElegida,
  estadoViajeAbierto,
  hayIdaElegida,
  parametrosViajeAbierto,
  sinIdaElegida,
} from '../../core/vuelos/viaje-abierto-url';
import { mensajeFueraDeRango, rangoFechasVuelo } from '../../core/vuelos/horizonte';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';
import { FiltrosBusqueda } from './filtros-busqueda/filtros-busqueda';
import { ModoViaje } from './modo-viaje/modo-viaje';
import { ListaResultados } from './lista-resultados/lista-resultados';
import { AccionTarjeta } from './tarjeta-resultado/tarjeta-resultado';
import { ViajeAbierto } from './viaje-abierto/viaje-abierto';

/** `AAAA-MM-DD` a una fecha local (sin desfase de zona horaria). */
function fechaDeIso(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m === null ? null : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Quita el indicador del estado del historial, para que recargar o volver no repitan el desplazamiento. */
function quitarEstadoIrAResultados(location: Location): void {
  const resto = { ...(location.getState() as Record<string, unknown> | null) };
  delete resto['irAResultados'];
  location.replaceState(location.path(), '', resto);
}

/**
 * Mensaje del error de la búsqueda. Si el 400 señala una fecha (`fechaDesde` o `fechaHasta`),
 * se muestra el mensaje de ese campo, que dice qué corregir.
 */
function mensajeDeBusqueda(err: unknown): string {
  const delCampo = erroresDeCampo(err).find(
    (e) => (e.campo === 'fechaDesde' || e.campo === 'fechaHasta') && e.mensaje.trim() !== '',
  );
  return delCampo === undefined ? mensajeDeError(err) : delCampo.mensaje;
}

/** El estado de navegación que deja el inicio: bajar a los resultados al llegar. */
function estadoIrAResultados(location: Location): boolean {
  const estado = location.getState() as { irAResultados?: boolean } | null;
  return estado?.irAResultados === true;
}

/**
 * «Buscar vuelos», `/vuelos` (HU-14, flujo 2): la búsqueda abierta con rango de fechas, en la
 * que se elige un vuelo y, si se quiere, un regreso posterior a su llegada. Los criterios, el orden y
 * la página viven en la URL: cada acción navega con los parámetros nuevos y la pantalla reacciona a
 * `queryParamMap` (volver atrás y recargar funcionan). Con `viaje=SOLO_IDA|IDA_Y_VUELTA` delega en
 * `ModoViaje` (flujo 1); con `ida=<código>` (y un rol que puede elegir), en `ViajeAbierto` (paso de
 * regreso y resumen). Una URL vieja con `?regreso=` se atiende sin ese parámetro.
 */
@Component({
  selector: 'app-busqueda-vuelos',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatDatepicker,
    MatDatepickerInput,
    MatDatepickerToggle,
    MatError,
    MatFormField,
    MatIcon,
    MatIconButton,
    MatInput,
    MatPrefix,
    MatProgressBar,
    MatProgressSpinner,
    MatSuffix,
    RouterLink,
    Aviso,
    AvisoRecomendaciones,
    TarjetaRecomendacion,
    AbrirCalendario,
    FiltrosBusqueda,
    SelectorRuta,
    ModoViaje,
    ListaResultados,
    ViajeAbierto,
  ],
  providers: [
    { provide: MAT_DATE_LOCALE, useValue: 'es-CO' },
    { provide: DateAdapter, useClass: AdaptadorFecha },
    { provide: MAT_DATE_FORMATS, useValue: FORMATOS_FECHA },
  ],
  templateUrl: './busqueda-vuelos.html',
  styleUrl: './busqueda-vuelos.scss',
})
export class BusquedaVuelos {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly busqueda = inject(BusquedaApiService);
  private readonly vuelosApi = inject(VuelosApiService);
  private readonly recomendaciones = inject(RecomendacionesApiService);
  private readonly sesion = inject(SesionService);
  private readonly injector = inject(Injector);
  private readonly location = inject(Location);
  private destruido = false;

  protected readonly maxPasajeros = MAX_PASAJEROS_BUSQUEDA;
  protected readonly rol = this.sesion.rol;
  /** Administrador y root solo consultan: sin «Elegir vuelo», siempre la lista. */
  protected readonly puedeElegir = computed(
    () => this.rol() !== 'ADMINISTRADOR' && this.rol() !== 'ROOT',
  );

  private readonly parametros = toSignal(this.ruta.queryParamMap, { requireSync: true });
  /** `viaje=SOLO_IDA|IDA_Y_VUELTA`: lo atiende `ModoViaje`; esta pantalla no consulta. */
  protected readonly modoViaje = computed(() => esModoViaje(this.parametros()));
  /** Criterios, orden y página tal como están en la URL. */
  protected readonly estado = computed<EstadoUrl>(() => estadoDeUrl(this.parametros()));
  /** La URL completa del flujo 2 (lista, vuelo elegido y filtros del regreso). */
  private readonly abierto = computed(() => estadoViajeAbierto(this.parametros()));
  /** Hay un vuelo de ida elegido y el rol puede elegir: se pinta `ViajeAbierto`. */
  protected readonly hayIda = computed(
    () => this.puedeElegir() && hayIdaElegida(this.parametros()),
  );
  /** Acción de las tarjetas de la lista: «Elegir vuelo», o ninguna para administrador y root. */
  protected readonly accionLista = computed<AccionTarjeta>(() =>
    this.puedeElegir() ? 'ELEGIR_VUELO' : 'NINGUNA',
  );
  /** URL de esta búsqueda tal como está: a ella vuelve la ficha. */
  protected readonly urlActual = computed(() => {
    const e = this.estado();
    return this.router.serializeUrl(
      this.router.createUrlTree([RUTA_BUSCAR_VUELOS], {
        queryParams: parametrosDeUrl(e.criterios, e.orden, e.pagina),
      }),
    );
  });

  protected readonly ciudades = signal<Ciudad[]>([]);

  // --- Recomendaciones (HU-27) ---
  protected readonly rutaRecomendaciones = RUTA_RECOMENDACIONES;
  /** Había una recomendación sin ver al abrir la pantalla (el aviso se mantiene toda la visita). */
  private readonly hayAvisoNuevo = signal(false);
  private readonly vuelosRecomendados = signal<VueloRecomendado[]>([]);
  /** La sección «Recomendado para ti» muestra solo los 3 primeros; «Ver todas» lleva a los 6. */
  protected readonly vuelosSeccion = computed(() => this.vuelosRecomendados().slice(0, 3));
  /** Estado de la navegación de las tarjetas hacia la ficha: esta búsqueda. */
  protected readonly estadoFichaRecomendado = computed(() => ({ volverA: this.urlActual() }));
  /** La vista abierta (flujo 2, lista): ni `ModoViaje` ni el resumen de `ViajeAbierto`. */
  private readonly vistaAbierta = computed(() => !this.modoViaje() && !this.hayIda());
  /**
   * `/vuelos` sin ningún parámetro de consulta (vista abierta sin criterios). Cuenta cualquier
   * parámetro de la URL: ninguno es solo de estado interno.
   */
  private readonly sinParametros = computed(() => this.parametros().keys.length === 0);
  /** Solo sin parámetros y con recomendaciones válidas se pinta «Recomendado para ti». */
  protected readonly verSeccionRecomendados = computed(
    () => this.vistaAbierta() && this.sinParametros() && this.vuelosSeccion().length > 0,
  );
  /**
   * El único aviso de recomendaciones de la pantalla (nunca dos): el de nuevas si hay una sin ver;
   * si no, y solo con parámetros, «Revisa las recomendaciones…» si hay al menos una válida.
   * También en el paso de regreso de `ViajeAbierto`; allí y en `ModoViaje`, no en el resumen.
   */
  protected readonly avisoRecomendaciones = computed<VarianteAvisoRecomendaciones | null>(() => {
    if (this.rol() !== 'CLIENTE') {
      return null;
    }
    if (this.hayAvisoNuevo()) {
      return 'NUEVAS';
    }
    return !this.sinParametros() && this.vuelosRecomendados().length > 0 ? 'REVISAR' : null;
  });
  private recomendacionesPedidas = false;

  // --- Fila principal ---
  protected readonly origen = signal('');
  protected readonly destino = signal('');
  protected readonly pasajeros = signal(1);
  /** Primer y último día elegibles: hoy en Colombia y 365 días más. */
  protected readonly rango = rangoFechasVuelo();
  protected readonly mensajeRango = mensajeFueraDeRango(this.rango.max);
  protected readonly fechas = new FormGroup({
    desde: new FormControl<Date | null>(null),
    hasta: new FormControl<Date | null>(null),
  });

  // --- Resultado ---
  protected readonly pagina = signal<PaginaBusqueda | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);

  /** «El vuelo N ya no está disponible» tras descartar la ida elegida. */
  protected readonly noDisponible = signal<string | null>(null);
  /** `ViajeAbierto` debe llevar el foco a su `h1` al abrirse (se eligió un vuelo). */
  protected readonly enfocarViaje = signal(false);

  /** «Buscar vuelos» está en curso: el botón muestra la carga hasta que llegan los resultados. */
  protected readonly buscando = signal(false);

  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');
  private readonly lista = viewChild(ListaResultados);
  private readonly cargaError = viewChild<ElementRef<HTMLElement>>('cargaError');
  private secuencia = 0;
  /** Quien espera a que termine la consulta en curso (el botón «Buscar vuelos»). */
  private alTerminarConsulta: (() => void) | null = null;
  /** El inicio pidió bajar a los resultados al terminar la primera consulta. */
  private bajarAlTerminar = estadoIrAResultados(this.location);
  /** «Cambiar ida» volvió a la lista: al terminar la carga, el foco va a su `h1`. */
  private enfocarListaAlTerminar = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destruido = true));
    this.vuelosApi.ciudades().then(
      (lista) => this.ciudades.set(lista),
      () => undefined, // Sin catálogo, la fila queda vacía; la búsqueda funciona igual.
    );
    // La sección se pide una sola vez, la primera vez que se ve la pantalla y
    // solo el cliente; buscar de nuevo no la vuelve a pedir. Si falla, no aparece nada.
    effect(() => {
      if (this.rol() !== 'CLIENTE' || this.recomendacionesPedidas) {
        return;
      }
      untracked(() => {
        this.recomendacionesPedidas = true;
        this.recomendaciones.seccion().then(
          (r) => {
            this.hayAvisoNuevo.set(r.aviso);
            this.vuelosRecomendados.set(r.vuelos);
          },
          () => undefined,
        );
      });
    });
    effect(() => {
      const estado = this.estado();
      if (this.modoViaje()) {
        return;
      }
      if (this.parametros().has('regreso')) {
        // Una URL vieja con `?regreso=` se atiende sin ese parámetro y sin aviso.
        untracked(
          () =>
            void this.router.navigate([RUTA_BUSCAR_VUELOS], {
              queryParams: parametrosViajeAbierto(this.abierto()),
              replaceUrl: true,
            }),
        );
        return;
      }
      if (this.hayIda()) {
        // `ViajeAbierto` consulta lo suyo; la lista queda como estaba para «Cambiar ida».
        return;
      }
      untracked(() => {
        this.enfocarViaje.set(false);
        this.sincronizar(estado.criterios);
        void this.consultar(estado, ++this.secuencia);
      });
    });
  }

  // ---------------------------------------------------------------- URL ↔ pantalla

  /** Copia los criterios de la URL a la fila principal (las cajas se restauran solas). */
  private sincronizar(c: CriteriosBusqueda): void {
    this.origen.set(c.origen);
    this.destino.set(c.destino);
    this.pasajeros.set(c.pasajeros);
    this.fechas.reset({ desde: fechaDeIso(c.fechaDesde), hasta: fechaDeIso(c.fechaHasta) });
  }

  /** Criterios según la pantalla: la fila principal y los filtros dados. */
  private criteriosDePantalla(filtros: FiltrosAplicados): CriteriosBusqueda {
    const { desde, hasta } = this.fechas.getRawValue();
    const iso = (d: Date | null) =>
      d instanceof Date && !Number.isNaN(d.getTime()) ? fechaAIso(d) : '';
    return {
      origen: this.origen(),
      destino: this.destino(),
      fechaDesde: iso(desde),
      fechaHasta: iso(hasta),
      horaDesde: filtros.horaDesde,
      horaHasta: filtros.horaHasta,
      precioMinimo: filtros.precioMinimo,
      precioMaximo: filtros.precioMaximo,
      clase: filtros.clase,
      tipo: filtros.tipo,
      duracionMaxima: filtros.duracionMaxima,
      pasajeros: this.pasajeros(),
      codigo: filtros.codigo,
    };
  }

  private navegar(
    criterios: CriteriosBusqueda,
    orden: OrdenBusqueda,
    pagina: number,
  ): Promise<boolean> {
    this.noDisponible.set(null);
    return this.router.navigate([RUTA_BUSCAR_VUELOS], {
      queryParams: parametrosDeUrl(criterios, orden, pagina),
    });
  }

  // ---------------------------------------------------------------- Acciones

  /** «Elegir vuelo»: agrega `ida` y copia hora, precio, clase y duración a los filtros del regreso. */
  protected elegir(codigo: number): void {
    this.noDisponible.set(null);
    this.enfocarViaje.set(true);
    void this.router.navigate([RUTA_BUSCAR_VUELOS], {
      queryParams: parametrosViajeAbierto(conIdaElegida(this.abierto(), codigo)),
    });
  }

  /** «Cambiar ida» (desde `ViajeAbierto`): vuelve a la lista con sus filtros y su página. */
  protected alCambiarIda(): void {
    this.noDisponible.set(null);
    this.enfocarListaAlTerminar = true;
    void this.router.navigate([RUTA_BUSCAR_VUELOS], {
      queryParams: parametrosViajeAbierto(sinIdaElegida(this.abierto())),
    });
  }

  /** La ida elegida ya no sirve: aviso y vuelta a la lista, sin vuelo elegido. */
  protected alIdaNoDisponible(codigo: number): void {
    this.noDisponible.set(`El vuelo ${codigo} ya no está disponible.`);
    void this.router.navigate([RUTA_BUSCAR_VUELOS], {
      queryParams: parametrosViajeAbierto(sinIdaElegida(this.abierto())),
      replaceUrl: true,
    });
  }

  /** «Buscar vuelos»: aplica la fila principal (con los filtros de la URL) y vuelve a la página 1. */
  protected async buscar(): Promise<void> {
    this.fechas.markAllAsTouched();
    if (this.fechas.invalid || this.buscando()) {
      return;
    }
    this.buscando.set(true);
    const criterios = this.criteriosDePantalla(this.estado().criterios);
    const terminada = new Promise<void>((resolver) => (this.alTerminarConsulta = resolver));
    const destino = this.router.serializeUrl(
      this.router.createUrlTree([RUTA_BUSCAR_VUELOS], {
        queryParams: parametrosDeUrl(criterios, this.estado().orden, 1),
      }),
    );
    if (destino === this.urlActual()) {
      // La URL no cambia y no habría consulta: se vuelve a pedir la misma búsqueda.
      this.noDisponible.set(null);
      void this.consultar(this.estado(), ++this.secuencia);
    } else if (!(await this.navegar(criterios, this.estado().orden, 1))) {
      this.alTerminarConsulta = null;
      this.buscando.set(false);
      return;
    }
    await esperarMinimo(terminada);
    if (this.destruido) {
      return;
    }
    this.buscando.set(false);
    this.bajarALosResultados();
  }

  /** Una caja de filtro se aplicó o se quitó: aplica la fila principal con los filtros nuevos. */
  protected alAplicarFiltros(filtros: FiltrosAplicados): void {
    if (this.fechas.invalid) {
      this.fechas.markAllAsTouched();
      return;
    }
    this.buscarConPantalla(filtros);
  }

  private buscarConPantalla(filtros: FiltrosAplicados): void {
    void this.navegar(this.criteriosDePantalla(filtros), this.estado().orden, 1);
  }

  /** Vacía solo una de las dos fechas. */
  protected borrarFecha(campo: 'desde' | 'hasta'): void {
    this.fechas.controls[campo].reset(null);
  }

  /** Primer día elegible de «hasta»: la mayor entre hoy y la fecha desde. */
  protected minimoHasta(): Date {
    const desde = this.fechas.controls.desde.value;
    return desde instanceof Date && !Number.isNaN(desde.getTime()) && desde > this.rango.min
      ? desde
      : this.rango.min;
  }

  /** `hasta` anterior a `desde` (y dentro del rango): mensaje propio. */
  protected hastaAntesDeDesde(): boolean {
    const { desde, hasta } = this.fechas.getRawValue();
    return (
      desde instanceof Date && hasta instanceof Date && hasta < desde && hasta >= this.rango.min
    );
  }

  /**
   * «Limpiar filtros»: quita solo los filtros desplegables (hora, precio, clase, tipo, duración
   * y código). Conserva origen, destino, «Salen desde», «Salen hasta», pasajeros y el orden; vuelve a
   * la página 1.
   */
  protected limpiarFiltros(): void {
    this.alAplicarFiltros({
      horaDesde: CRITERIOS_VACIOS.horaDesde,
      horaHasta: CRITERIOS_VACIOS.horaHasta,
      precioMinimo: null,
      precioMaximo: null,
      clase: null,
      tipo: null,
      duracionMaxima: null,
      codigo: null,
    });
  }

  protected cambiarPasajeros(delta: number): void {
    this.pasajeros.update((n) => Math.min(MAX_PASAJEROS_BUSQUEDA, Math.max(1, n + delta)));
  }

  /** «Ordenar por»: Salida, o Precio (el segundo clic invierte el sentido). */
  protected ordenar(por: 'SALIDA' | 'PRECIO'): void {
    const { criterios, orden } = this.estado();
    let nuevo: OrdenBusqueda = 'SALIDA';
    if (por === 'PRECIO') {
      nuevo = orden === 'PRECIO_ASC' ? 'PRECIO_DESC' : 'PRECIO_ASC';
    }
    void this.navegar(criterios, nuevo, 1);
  }

  protected cambiarPagina(pagina: number): void {
    const { criterios, orden } = this.estado();
    void this.navegar(criterios, orden, pagina);
  }

  protected reintentar(): void {
    void this.consultar(this.estado(), ++this.secuencia);
  }

  // ---------------------------------------------------------------- Carga

  private async consultar(estado: EstadoUrl, mia: number): Promise<void> {
    this.error.set(null);
    this.cargando.set(true);
    let corrigiendo = false;
    try {
      const pagina = await this.busqueda.buscar(estado.criterios, estado.orden, estado.pagina);
      if (mia === this.secuencia) {
        const corregida = paginaCorregida(estado.pagina, pagina.total, pagina.tamano);
        if (corregida !== null) {
          // La página no existe: no se pinta y la URL pasa a la última, sin dejar rastro en Atrás.
          corrigiendo = true;
          void this.router.navigate([RUTA_BUSCAR_VUELOS], {
            queryParams: parametrosDeUrl(estado.criterios, estado.orden, corregida),
            replaceUrl: true,
          });
        } else {
          this.pagina.set(pagina);
          this.cargando.set(false);
        }
      }
    } catch (err) {
      if (mia === this.secuencia) {
        this.error.set(mensajeDeBusqueda(err));
        this.cargando.set(false);
      }
    } finally {
      if (mia === this.secuencia && !corrigiendo) {
        this.enfocarTitulo();
        this.alTerminarConsulta?.();
        this.alTerminarConsulta = null;
        if (this.bajarAlTerminar) {
          this.bajarAlTerminar = false;
          quitarEstadoIrAResultados(this.location);
          this.bajarALosResultados();
        }
      }
    }
  }

  /** Baja a la cabecera de los resultados y enfoca su encabezado; con error, al aviso. */
  private bajarALosResultados(): void {
    afterNextRender(
      () => {
        const lista = this.lista();
        const cabecera = lista?.cabecera()?.nativeElement;
        const encabezado = lista?.encabezado()?.nativeElement;
        if (cabecera && encabezado && this.error() === null) {
          irAResultados(cabecera, encabezado);
          return;
        }
        const aviso = this.cargaError()?.nativeElement;
        if (aviso) {
          irAResultados(aviso, aviso);
        }
      },
      { injector: this.injector },
    );
  }

  /** Tras «Cambiar ida», lleva el foco al `h1` de la lista. */
  private enfocarTitulo(): void {
    if (!this.enfocarListaAlTerminar) {
      return;
    }
    this.enfocarListaAlTerminar = false;
    afterNextRender(() => this.encabezado()?.nativeElement.focus(), { injector: this.injector });
  }
}
