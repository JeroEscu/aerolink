import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, Router } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { AvisoProximaIteracion } from '../../../compartido/aviso-proxima-iteracion/aviso-proxima-iteracion';
import { erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import {
  CRITERIOS_VACIOS,
  CriteriosBusqueda,
  EstadoViajeAbierto,
  FILTROS_REGRESO_VACIOS,
  FiltrosAplicados,
  OrdenBusqueda,
  PaginaBusqueda,
  PasoModoViaje,
  ResultadoBusqueda,
} from '../../../core/modelos/busqueda';
import { RUTA_BUSCAR_VUELOS } from '../../../core/rutas';
import { BusquedaApiService } from '../../../core/vuelos/busqueda-api.service';
import {
  consultaElegido,
  consultaRegresoAbierto,
  consultaRegresoAbiertoElegido,
  estadoViajeAbierto,
  parametrosViajeAbierto,
  pasoAbierto,
} from '../../../core/vuelos/viaje-abierto-url';
import { FiltrosBusqueda } from '../filtros-busqueda/filtros-busqueda';
import { ListaResultados } from '../lista-resultados/lista-resultados';
import { ResumenViaje } from '../resumen-viaje/resumen-viaje';
import { TarjetaResultado } from '../tarjeta-resultado/tarjeta-resultado';

const CAMPOS_CON_MENSAJE = ['regresoDe', 'elegido', 'codigo'];

/** Si el 400 señala el vuelo elegido, se muestra el mensaje de ese campo. */
function mensajeDeBusqueda(err: unknown): string {
  const delCampo = erroresDeCampo(err).find(
    (e) => CAMPOS_CON_MENSAJE.includes(e.campo) && e.mensaje.trim() !== '',
  );
  return delCampo === undefined ? mensajeDeError(err) : delCampo.mensaje;
}

/**
 * Flujo 2 de la búsqueda con un vuelo ya elegido (U15): el paso de regreso («Tu vuelo elegido» y
 * «¿También necesitas regreso?») y el resumen del viaje. Lo pinta `BusquedaVuelos` cuando la URL trae
 * `ida=<código>`. Todo el estado vive en la URL (ver `viaje-abierto-url.ts`): cada acción navega y la
 * pantalla reacciona a `queryParamMap`. La ida y el regreso elegidos se comprueban al cargar con
 * `elegido` y `regresoDe` (nunca se guardan); si la ida ya no sirve se avisa al padre, que vuelve a
 * la lista; si el regreso ya no sirve, se vuelve a este paso. «Cambiar ida» también la resuelve el
 * padre, que es dueño de la lista.
 */
@Component({
  selector: 'app-viaje-abierto',
  imports: [
    MatButton,
    MatIcon,
    MatProgressBar,
    Aviso,
    AvisoProximaIteracion,
    FiltrosBusqueda,
    ListaResultados,
    ResumenViaje,
    TarjetaResultado,
  ],
  templateUrl: './viaje-abierto.html',
  styleUrl: './viaje-abierto.scss',
})
export class ViajeAbierto {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly busqueda = inject(BusquedaApiService);
  private readonly injector = inject(Injector);

  /** El padre acaba de elegir el vuelo: al terminar la primera carga, el foco va al `h1` (m1). */
  readonly enfocarAlIniciar = input(false);
  /** «Cambiar ida»: el padre vuelve a la lista con sus filtros y su página. */
  readonly cambiarIda = output<void>();
  /** La ida elegida ya no sirve (código): el padre avisa y vuelve a la lista. */
  readonly idaNoDisponible = output<number>();

  private readonly parametros = toSignal(this.ruta.queryParamMap, { requireSync: true });
  protected readonly estado = computed<EstadoViajeAbierto>(() =>
    estadoViajeAbierto(this.parametros()),
  );
  protected readonly paso = computed<PasoModoViaje>(() => pasoAbierto(this.estado()));
  protected readonly soloIda = computed(() => this.estado().soloIda);
  /** URL de este estado tal como está: a ella vuelve la ficha (U14). */
  protected readonly urlActual = computed(() =>
    this.router.serializeUrl(
      this.router.createUrlTree([RUTA_BUSCAR_VUELOS], {
        queryParams: parametrosViajeAbierto(this.estado()),
      }),
    ),
  );
  protected readonly pasajeros = computed(() => this.estado().criterios.pasajeros);

  /** Los filtros del regreso como criterios, para las cajas de «Filtrar por». */
  protected readonly criteriosRegreso = computed<CriteriosBusqueda>(() => ({
    ...CRITERIOS_VACIOS,
    ...this.estado().filtrosRegreso,
  }));
  protected readonly hayFiltros = computed(() => {
    const f = this.estado().filtrosRegreso;
    return (
      f.horaDesde !== '' ||
      f.horaHasta !== '' ||
      f.precioMaximo !== null ||
      f.clase !== null ||
      f.duracionMaxima !== null
    );
  });

  // --- Resultado ---
  protected readonly pagina = signal<PaginaBusqueda | null>(null);
  protected readonly vueloIda = signal<ResultadoBusqueda | null>(null);
  protected readonly vueloVuelta = signal<ResultadoBusqueda | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  /** «El vuelo N ya no está disponible» tras descartar el regreso elegido. */
  protected readonly noDisponible = signal<string | null>(null);

  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');
  private secuencia = 0;
  private pasoCargado: PasoModoViaje | null = null;
  private primeraCarga = true;
  private destruido = false;
  /** Una acción cambió de paso: al terminar la carga, el foco va al `h1` del paso nuevo (m1). */
  private enfocarAlTerminar = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destruido = true));
    effect(() => {
      const estado = this.estado();
      const paso = this.paso();
      untracked(() => void this.cargar(estado, paso));
    });
  }

  // ---------------------------------------------------------------- Navegación

  private navegar(
    estado: EstadoViajeAbierto,
    opciones: { reemplazar?: boolean; conservarAviso?: boolean; enfocar?: boolean } = {},
  ): Promise<boolean> {
    if (opciones.conservarAviso !== true) {
      this.noDisponible.set(null);
    }
    if (opciones.enfocar === true) {
      this.enfocarAlTerminar = true;
    }
    return this.router.navigate([RUTA_BUSCAR_VUELOS], {
      queryParams: parametrosViajeAbierto(estado),
      replaceUrl: opciones.reemplazar === true,
    });
  }

  /** «Elegir regreso». */
  protected elegirRegreso(codigo: number): void {
    void this.navegar({ ...this.estado(), vuelta: codigo, soloIda: false }, { enfocar: true });
  }

  /** «Continuar solo con ida»: al resumen con un solo vuelo. */
  protected continuarSoloIda(): void {
    void this.navegar({ ...this.estado(), vuelta: null, soloIda: true }, { enfocar: true });
  }

  /** «Agregar regreso»: vuelve al paso de regreso con sus filtros. */
  protected agregarRegreso(): void {
    void this.navegar({ ...this.estado(), vuelta: null, soloIda: false }, { enfocar: true });
  }

  /** «Cambiar regreso»: vuelve al paso de regreso con la ida elegida. */
  protected cambiarRegreso(): void {
    void this.navegar({ ...this.estado(), vuelta: null, soloIda: false }, { enfocar: true });
  }

  protected alAplicarFiltros(f: FiltrosAplicados): void {
    void this.navegar({
      ...this.estado(),
      filtrosRegreso: {
        horaDesde: f.horaDesde,
        horaHasta: f.horaHasta,
        precioMaximo: f.precioMaximo,
        clase: f.clase,
        duracionMaxima: f.duracionMaxima,
      },
      paginaRegreso: 1,
    });
  }

  protected limpiarFiltros(): void {
    void this.navegar({
      ...this.estado(),
      filtrosRegreso: { ...FILTROS_REGRESO_VACIOS },
      paginaRegreso: 1,
    });
  }

  protected ordenar(por: 'SALIDA' | 'PRECIO'): void {
    const e = this.estado();
    let orden: OrdenBusqueda = 'SALIDA';
    if (por === 'PRECIO') {
      orden = e.ordenRegreso === 'PRECIO_ASC' ? 'PRECIO_DESC' : 'PRECIO_ASC';
    }
    void this.navegar({ ...e, ordenRegreso: orden, paginaRegreso: 1 });
  }

  protected cambiarPagina(pagina: number): void {
    void this.navegar({ ...this.estado(), paginaRegreso: pagina });
  }

  protected reintentar(): void {
    void this.cargar(this.estado(), this.paso());
  }

  // ---------------------------------------------------------------- Carga

  private async cargar(e: EstadoViajeAbierto, paso: PasoModoViaje): Promise<void> {
    if (e.ida === null) {
      return; // El padre ya está quitando esta pantalla.
    }
    const mia = ++this.secuencia;
    this.error.set(null);
    if (paso !== this.pasoCargado) {
      this.pasoCargado = paso;
      this.pagina.set(null);
      this.vueloIda.set(null);
      this.vueloVuelta.set(null);
    }
    this.cargando.set(true);
    let enfocar = true;
    try {
      if (paso === 'REGRESO') {
        const [ida, regreso] = await this.consultarJuntas(
          this.busqueda.consultar(consultaElegido(e)),
          this.busqueda.consultar(consultaRegresoAbierto(e)),
        );
        if (mia !== this.secuencia) {
          return;
        }
        if (ida.elementos.length === 0) {
          enfocar = false;
          this.idaNoDisponible.emit(e.ida);
          return;
        }
        this.vueloIda.set(ida.elementos[0]);
        this.pagina.set(regreso);
      } else {
        const [ida, vuelta] = await this.consultarJuntas(
          this.busqueda.consultar(consultaElegido(e)),
          e.vuelta === null
            ? Promise.resolve(null)
            : this.busqueda.consultar(consultaRegresoAbiertoElegido(e)),
        );
        if (mia !== this.secuencia) {
          return;
        }
        if (ida.elementos.length === 0) {
          enfocar = false;
          this.idaNoDisponible.emit(e.ida);
          return;
        }
        if (vuelta !== null && vuelta.elementos.length === 0) {
          enfocar = false;
          this.noDisponible.set(`El vuelo ${e.vuelta} ya no está disponible.`);
          await this.navegar(
            { ...e, vuelta: null, soloIda: false },
            { reemplazar: true, conservarAviso: true },
          );
          return;
        }
        this.vueloIda.set(ida.elementos[0]);
        this.vueloVuelta.set(vuelta?.elementos[0] ?? null);
      }
    } catch (err) {
      if (mia === this.secuencia) {
        this.error.set(mensajeDeBusqueda(err));
      }
    } finally {
      if (mia === this.secuencia) {
        this.cargando.set(false);
        if (enfocar) {
          this.enfocarTitulo();
        }
      }
    }
  }

  /**
   * Pide a la vez la comprobación de la ida y la segunda consulta. Si la ida ya no existe, la API
   * responde 400 a la segunda (`regresoDe` inexistente) pero 200 vacío a la primera: manda la primera,
   * para avisar «El vuelo N ya no está disponible» en vez del error.
   */
  private async consultarJuntas<T>(
    ida: Promise<PaginaBusqueda>,
    otra: Promise<T>,
  ): Promise<[PaginaBusqueda, T]> {
    const [resultadoIda, resultadoOtra] = await Promise.allSettled([ida, otra]);
    if (resultadoIda.status === 'rejected') {
      throw resultadoIda.reason;
    }
    if (resultadoIda.value.elementos.length === 0) {
      return [resultadoIda.value, null as T];
    }
    if (resultadoOtra.status === 'rejected') {
      throw resultadoOtra.reason;
    }
    return [resultadoIda.value, resultadoOtra.value];
  }

  /** Tras una acción de cambio de paso (o al abrirse), lleva el foco al `h1` del estado nuevo (m1). */
  private enfocarTitulo(): void {
    const alIniciar = this.primeraCarga && this.enfocarAlIniciar();
    this.primeraCarga = false;
    if ((!this.enfocarAlTerminar && !alIniciar) || this.destruido) {
      return;
    }
    this.enfocarAlTerminar = false;
    afterNextRender(() => this.encabezado()?.nativeElement.focus(), { injector: this.injector });
  }
}
