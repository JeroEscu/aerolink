import { Location } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  Injector,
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
import {
  AvisoRecomendaciones,
  VarianteAvisoRecomendaciones,
} from '../../../compartido/aviso-recomendaciones/aviso-recomendaciones';
import { erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import {
  CRITERIOS_VACIOS,
  CriteriosBusqueda,
  EstadoModoViaje,
  FILTROS_REGRESO_VACIOS,
  FiltrosAplicados,
  OrdenBusqueda,
  PaginaBusqueda,
  PasoModoViaje,
  ResultadoBusqueda,
} from '../../../core/modelos/busqueda';
import { ClaseVuelo, Ciudad } from '../../../core/modelos/vuelo';
import { irAResultados } from '../../../core/navegacion/ir-a-resultados';
import { RUTA_BUSCAR_VUELOS, RUTA_INICIO } from '../../../core/rutas';
import { SesionService } from '../../../core/sesion/sesion.service';
import { BusquedaApiService } from '../../../core/vuelos/busqueda-api.service';
import {
  busquedaCompleta,
  consultaIdaElegida,
  consultaLista,
  consultaRegreso,
  consultaRegresoElegido,
  estadoModoViaje,
  filtrosDeLista,
  parametrosInicio,
  parametrosModoViaje,
  parametrosOtrasFechas,
  pasoDe,
} from '../../../core/vuelos/modo-viaje-url';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import { FiltrosBusqueda } from '../filtros-busqueda/filtros-busqueda';
import { ListaResultados } from '../lista-resultados/lista-resultados';
import { paginaCorregida } from '../../../core/paginacion/pagina-corregida';
import { clasesDeUrl, parametrosDeClases } from '../../../core/vuelos/clases-url';
import { IniciarReserva } from '../iniciar-reserva';
import { ClasesElegidas, ResumenViaje, Tramo } from '../resumen-viaje/resumen-viaje';
import { AccionTarjeta, TarjetaResultado } from '../tarjeta-resultado/tarjeta-resultado';

const CAMPOS_CON_MENSAJE = ['fechaDesde', 'fechaHasta', 'fechaRegreso', 'regresoDe'];

/** Si el 400 señala una fecha o el vuelo de ida, se muestra el mensaje de ese campo. */
function mensajeDeBusqueda(err: unknown): string {
  const delCampo = erroresDeCampo(err).find(
    (e) => CAMPOS_CON_MENSAJE.includes(e.campo) && e.mensaje.trim() !== '',
  );
  return delCampo === undefined ? mensajeDeError(err) : delCampo.mensaje;
}

/** `AAAA-MM-DD` a `dd/mm/aaaa`; vacío si no encaja. */
function textoDeFecha(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m === null ? '' : `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Flujo 1 de la búsqueda dentro de `/vuelos`: elegir un viaje de solo ida o de ida y
 * vuelta con la ruta y los días exactos del inicio, sin reservar ni comprar. Solo ida: «Elige tu
 * vuelo» y «Resumen de tu viaje». Ida y vuelta: «Elige tu vuelo de ida», «Elige tu vuelo de
 * regreso» y el resumen. Todo el estado vive en la URL (`viaje=SOLO_IDA|IDA_Y_VUELTA`, ver
 * `modo-viaje-url.ts`): cada acción navega y la pantalla reacciona a `queryParamMap`, así recargar,
 * Atrás y la ficha conservan el estado. Los vuelos elegidos se comprueban con la propia búsqueda
 * (`codigo`, `tamano=1`) al abrir el regreso y el resumen; si ya no sirven, se avisa y se vuelve al
 * paso de ese vuelo. Administrador y root solo consultan: siempre ven la lista, sin «Elegir…».
 */
@Component({
  selector: 'app-modo-viaje',
  imports: [
    MatButton,
    MatIcon,
    MatProgressBar,
    Aviso,
    AvisoRecomendaciones,
    FiltrosBusqueda,
    ListaResultados,
    ResumenViaje,
    TarjetaResultado,
  ],
  templateUrl: './modo-viaje.html',
  styleUrl: './modo-viaje.scss',
  providers: [IniciarReserva],
})
export class ModoViaje {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly busqueda = inject(BusquedaApiService);
  private readonly vuelosApi = inject(VuelosApiService);
  private readonly sesion = inject(SesionService);
  private readonly injector = inject(Injector);
  private readonly location = inject(Location);
  protected readonly reserva = inject(IniciarReserva);

  /** Aviso de recomendaciones que decide `BusquedaVuelos`; aquí solo en los pasos de lista. */
  readonly avisoRecomendaciones = input<VarianteAvisoRecomendaciones | null>(null);

  protected readonly rol = this.sesion.rol;
  /** Administrador y root solo consultan: sin «Elegir…», siempre la lista. */
  protected readonly puedeElegir = computed(
    () => this.rol() !== 'ADMINISTRADOR' && this.rol() !== 'ROOT',
  );

  private readonly parametros = toSignal(this.ruta.queryParamMap, { requireSync: true });
  // Cambiar solo la clase no cambia el estado: igualdad por valor para no recargar el resumen.
  protected readonly estado = computed<EstadoModoViaje>(() => estadoModoViaje(this.parametros()), {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  protected readonly clasesUrl = computed(() => clasesDeUrl(this.parametros()));
  protected readonly soloIda = computed(() => this.estado().tipoViaje === 'SOLO_IDA');
  protected readonly completa = computed(() => busquedaCompleta(this.estado()));
  protected readonly paso = computed<PasoModoViaje>(() =>
    pasoDe(this.estado(), this.puedeElegir()),
  );
  /** URL de este estado tal como está: a ella vuelve la ficha. */
  protected readonly urlActual = computed(() =>
    this.router.serializeUrl(
      this.router.createUrlTree([RUTA_BUSCAR_VUELOS], {
        queryParams: {
          ...parametrosModoViaje(this.estado()),
          ...parametrosDeClases(this.clasesUrl()),
        },
      }),
    ),
  );

  protected readonly titulo = computed(() => {
    switch (this.paso()) {
      case 'LISTA':
        return this.soloIda() ? 'Elige tu vuelo' : 'Elige tu vuelo de ida';
      case 'REGRESO':
        return 'Elige tu vuelo de regreso';
      default:
        return 'Resumen de tu viaje';
    }
  });

  /** Acción de las tarjetas de la lista: «Elegir vuelo» (solo ida), «Elegir ida» o ninguna. */
  protected readonly accionLista = computed<AccionTarjeta>(() => {
    if (!this.puedeElegir()) {
      return 'NINGUNA';
    }
    return this.soloIda() ? 'ELEGIR_VUELO' : 'ELEGIR_IDA';
  });

  private readonly ciudades = signal<Ciudad[]>([]);

  /**
   * «Solo ida · Bogotá → Medellín · Fecha 01/12/2026 · 2 pasajeros» o «Ida y vuelta · … · Salida
   * 01/12/2026 · Regreso 05/12/2026 · 2 pasajeros».
   */
  protected readonly resumenBusqueda = computed(() => {
    const e = this.estado();
    const nombre = (id: string) => this.ciudades().find((c) => c.id === id)?.nombre ?? '';
    const n = e.criterios.pasajeros;
    const partes =
      e.tipoViaje === 'SOLO_IDA'
        ? ['Solo ida', `${nombre(e.criterios.origen)} → ${nombre(e.criterios.destino)}`]
        : ['Ida y vuelta', `${nombre(e.criterios.origen)} → ${nombre(e.criterios.destino)}`];
    if (e.tipoViaje === 'SOLO_IDA') {
      partes.push(`Fecha ${textoDeFecha(e.fechaIda)}`);
    } else {
      partes.push(`Salida ${textoDeFecha(e.fechaIda)}`, `Regreso ${textoDeFecha(e.fechaRegreso)}`);
    }
    partes.push(n === 1 ? '1 pasajero' : `${n} pasajeros`);
    return partes.join(' · ');
  });

  /** Los filtros del regreso como criterios, para las cajas de «Filtrar por» del paso de regreso. */
  protected readonly criteriosRegreso = computed<CriteriosBusqueda>(() => ({
    ...CRITERIOS_VACIOS,
    ...this.estado().filtrosRegreso,
  }));

  /**
   * Hay algún filtro puesto en el paso actual (hora, precio, clase o duración; el flujo 1 no tiene
   * tipo ni código): los de la lista de ida, o los `r*` en el paso de regreso.
   */
  protected readonly hayFiltros = computed(() => {
    const f = this.paso() === 'REGRESO' ? this.estado().filtrosRegreso : this.estado().criterios;
    return (
      f.horaDesde !== '' ||
      f.horaHasta !== '' ||
      f.precioMinimo !== null ||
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
  /** «El vuelo N ya no está disponible» tras volver a un paso anterior. */
  protected readonly noDisponible = signal<string | null>(null);

  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');
  private readonly lista = viewChild(ListaResultados);
  private readonly cargaError = viewChild<ElementRef<HTMLElement>>('cargaError');
  private secuencia = 0;
  /** El inicio pidió bajar a los resultados al terminar la primera consulta. */
  private bajarAlTerminar =
    (this.location.getState() as { irAResultados?: boolean } | null)?.irAResultados === true;
  private pasoCargado: PasoModoViaje | null = null;
  /** Una acción cambió de paso: al terminar la carga, el foco va al `h1` del paso nuevo. */
  private enfocarAlTerminar = false;

  constructor() {
    this.vuelosApi.ciudades().then(
      (lista) => this.ciudades.set(lista),
      () => undefined, // Sin catálogo, el resumen muestra la ruta sin nombres.
    );
    effect(() => {
      const estado = this.estado();
      const paso = this.paso();
      untracked(() => void this.cargar(estado, paso));
    });
  }

  // ---------------------------------------------------------------- Navegación

  private navegar(
    estado: EstadoModoViaje,
    opciones: { reemplazar?: boolean; conservarAviso?: boolean; enfocar?: boolean } = {},
  ): Promise<boolean> {
    if (opciones.conservarAviso !== true) {
      this.noDisponible.set(null);
    }
    if (opciones.enfocar === true) {
      this.enfocarAlTerminar = true;
    }
    return this.router.navigate([RUTA_BUSCAR_VUELOS], {
      queryParams: { ...parametrosModoViaje(estado), ...this.clasesConservadas(estado) },
      replaceUrl: opciones.reemplazar === true,
    });
  }

  /** Las clases elegidas siguen en la URL mientras el vuelo de su tramo no cambie. */
  private clasesConservadas(destino: {
    ida: number | null;
    vuelta: number | null;
  }): Record<string, string> {
    const actual = this.estado();
    const c = this.clasesUrl();
    return parametrosDeClases({
      claseIda: destino.ida !== null && destino.ida === actual.ida ? c.claseIda : null,
      claseVuelta:
        destino.vuelta !== null && destino.vuelta === actual.vuelta ? c.claseVuelta : null,
    });
  }

  /** «Elegir vuelo» (solo ida), «Elegir ida» o «Elegir regreso» según el paso. */
  protected elegir(codigo: number): void {
    const e = this.estado();
    if (this.paso() === 'LISTA') {
      // En solo ida la página sigue siendo la de la lista, para que «Cambiar vuelo» vuelva a ella.
      const pagina = this.soloIda() ? e.pagina : 1;
      void this.navegar(
        {
          ...e,
          ida: codigo,
          vuelta: null,
          pagina,
          // Los filtros del regreso arrancan copiados de los de la ida.
          filtrosRegreso: filtrosDeLista(e.criterios),
        },
        { enfocar: true },
      );
    } else {
      void this.navegar({ ...e, vuelta: codigo }, { enfocar: true });
    }
  }

  /** «Cambiar vuelo» (solo ida): vuelve a la lista con sus filtros y su página. */
  protected cambiarVuelo(): void {
    void this.navegar(
      { ...this.estado(), ida: null, vuelta: null, filtrosRegreso: { ...FILTROS_REGRESO_VACIOS } },
      { enfocar: true },
    );
  }

  protected cambiarIda(): void {
    void this.navegar(
      {
        ...this.estado(),
        ida: null,
        vuelta: null,
        pagina: 1,
        filtrosRegreso: { ...FILTROS_REGRESO_VACIOS },
      },
      { enfocar: true },
    );
  }

  protected cambiarRegreso(): void {
    void this.navegar({ ...this.estado(), vuelta: null }, { enfocar: true });
  }

  /** Cambia la clase de un vuelo del resumen: queda en la URL, sin añadir una entrada al historial. */
  protected cambiarClase(cambio: { tramo: Tramo; clase: ClaseVuelo }): void {
    this.reserva.limpiarError();
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams:
        cambio.tramo === 'ida' ? { claseIda: cambio.clase } : { claseVuelta: cambio.clase },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** «Reservar»: el visitante pide sesión; el cliente cotiza y abre el formulario de viajeros. */
  protected reservar(clases: ClasesElegidas): void {
    const ida = this.vueloIda();
    if (ida === null) {
      return;
    }
    const vuelta = this.vueloVuelta();
    const vuelos = [{ codigo: ida.codigo, clase: clases.ida }];
    if (vuelta !== null) {
      vuelos.push({ codigo: vuelta.codigo, clase: clases.vuelta ?? 'ECONOMICA' });
    }
    void this.reserva.reservar({
      pasajeros: this.estado().criterios.pasajeros,
      vuelos,
      volver: this.urlActual(),
    });
  }

  /** «Agregar al carrito»: el visitante pide sesión; el cliente (también el menor) agrega los vuelos. */
  protected agregarAlCarrito(clases: ClasesElegidas): void {
    const ida = this.vueloIda();
    if (ida === null) {
      return;
    }
    const vuelta = this.vueloVuelta();
    const vuelos = [{ codigo: ida.codigo, clase: clases.ida }];
    if (vuelta !== null) {
      vuelos.push({ codigo: vuelta.codigo, clase: clases.vuelta ?? 'ECONOMICA' });
    }
    void this.reserva.agregarAlCarrito({ pasajeros: this.estado().criterios.pasajeros, vuelos });
  }

  protected modificarBusqueda(): void {
    void this.router.navigate([RUTA_INICIO], { queryParams: parametrosInicio(this.estado()) });
  }

  /** «Ver vuelos en otras fechas»: el flujo 2 con origen, destino y pasajeros, sin fechas. */
  protected verOtrasFechas(): void {
    void this.router.navigate([RUTA_BUSCAR_VUELOS], {
      queryParams: parametrosOtrasFechas(this.estado()),
    });
  }

  /** Aplica las cajas de «Filtrar por»: a los de la ida, o a los `r*` en el paso de regreso. */
  protected alAplicarFiltros(f: FiltrosAplicados): void {
    const e = this.estado();
    if (this.paso() === 'REGRESO') {
      void this.navegar({
        ...e,
        filtrosRegreso: {
          horaDesde: f.horaDesde,
          horaHasta: f.horaHasta,
          precioMinimo: f.precioMinimo,
          precioMaximo: f.precioMaximo,
          clase: f.clase,
          duracionMaxima: f.duracionMaxima,
        },
        pagina: 1,
      });
      return;
    }
    void this.navegar({
      ...e,
      criterios: { ...e.criterios, ...f, tipo: null, codigo: null },
      pagina: 1,
    });
  }

  /**
   * Quita solo hora, precio, clase y duración. En el paso de regreso
   * borra solo los `r*` y deja intactos los de la ida.
   */
  protected limpiarFiltros(): void {
    const e = this.estado();
    if (this.paso() === 'REGRESO') {
      void this.navegar({ ...e, filtrosRegreso: { ...FILTROS_REGRESO_VACIOS }, pagina: 1 });
      return;
    }
    void this.navegar({
      ...e,
      criterios: {
        ...e.criterios,
        horaDesde: CRITERIOS_VACIOS.horaDesde,
        horaHasta: CRITERIOS_VACIOS.horaHasta,
        precioMinimo: null,
        precioMaximo: null,
        clase: null,
        tipo: null,
        duracionMaxima: null,
      },
      pagina: 1,
    });
  }

  protected ordenar(por: 'SALIDA' | 'PRECIO'): void {
    const e = this.estado();
    let orden: OrdenBusqueda = 'SALIDA';
    if (por === 'PRECIO') {
      orden = e.orden === 'PRECIO_ASC' ? 'PRECIO_DESC' : 'PRECIO_ASC';
    }
    void this.navegar({ ...e, orden, pagina: 1 });
  }

  protected cambiarPagina(pagina: number): void {
    void this.navegar({ ...this.estado(), pagina });
  }

  protected reintentar(): void {
    void this.cargar(this.estado(), this.paso());
  }

  // ---------------------------------------------------------------- Carga

  private async cargar(e: EstadoModoViaje, paso: PasoModoViaje): Promise<void> {
    const mia = ++this.secuencia;
    this.error.set(null);
    if (!busquedaCompleta(e)) {
      // No se consulta: se avisa y se ofrece «Modificar búsqueda».
      this.pagina.set(null);
      this.cargando.set(false);
      return;
    }
    if (paso !== this.pasoCargado) {
      this.pasoCargado = paso;
      this.pagina.set(null);
      this.vueloIda.set(null);
      this.vueloVuelta.set(null);
    }
    this.cargando.set(true);
    let corrigiendo = false;
    // La página pedida no existe: no se pinta y la URL pasa a la última, sin dejar rastro en Atrás.
    const corregirPagina = (pagina: PaginaBusqueda): boolean => {
      const corregida = paginaCorregida(e.pagina, pagina.total, pagina.tamano);
      if (corregida === null) {
        return false;
      }
      corrigiendo = true;
      void this.navegar({ ...e, pagina: corregida }, { reemplazar: true, conservarAviso: true });
      return true;
    };
    try {
      if (paso === 'LISTA') {
        const pagina = await this.busqueda.consultar(consultaLista(e));
        if (mia === this.secuencia && !corregirPagina(pagina)) {
          this.pagina.set(pagina);
        }
      } else if (paso === 'REGRESO') {
        const [ida, regreso] = await Promise.all([
          this.busqueda.consultar(consultaIdaElegida(e)),
          this.busqueda.consultar(consultaRegreso(e)),
        ]);
        if (mia !== this.secuencia) {
          return;
        }
        if (ida.elementos.length === 0) {
          await this.descartarIda(e);
          return;
        }
        if (corregirPagina(regreso)) {
          return;
        }
        this.vueloIda.set(ida.elementos[0]);
        this.pagina.set(regreso);
      } else {
        const [ida, vuelta] = await Promise.all([
          this.busqueda.consultar(consultaIdaElegida(e)),
          e.tipoViaje === 'SOLO_IDA' ? Promise.resolve(null) : this.consultarRegresoElegido(e),
        ]);
        if (mia !== this.secuencia) {
          return;
        }
        if (ida.elementos.length === 0) {
          await this.descartarIda(e);
          return;
        }
        if (vuelta !== null && vuelta.elementos.length === 0) {
          await this.descartarVuelta(e);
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
      if (mia === this.secuencia && !corrigiendo) {
        this.cargando.set(false);
        this.enfocarTitulo();
        if (this.bajarAlTerminar) {
          this.bajarAlTerminar = false;
          this.quitarEstadoDeNavegacion();
          this.bajarALosResultados();
        }
      }
    }
  }

  /** Quita el indicador del historial, para que recargar o volver no repitan el desplazamiento. */
  private quitarEstadoDeNavegacion(): void {
    const resto = { ...(this.location.getState() as Record<string, unknown> | null) };
    delete resto['irAResultados'];
    this.location.replaceState(this.location.path(), '', resto);
  }

  /** Baja a la cabecera de los resultados y enfoca su encabezado; sin lista, al título o al aviso. */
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
        const destino = this.cargaError()?.nativeElement ?? this.encabezado()?.nativeElement;
        if (destino) {
          irAResultados(destino, destino);
        }
      },
      { injector: this.injector },
    );
  }

  private consultarRegresoElegido(e: EstadoModoViaje): Promise<PaginaBusqueda> {
    return this.busqueda.consultar(consultaRegresoElegido(e));
  }

  /** Tras una acción de cambio de paso, lleva el foco al `h1` del estado nuevo. */
  private enfocarTitulo(): void {
    if (!this.enfocarAlTerminar) {
      return;
    }
    this.enfocarAlTerminar = false;
    afterNextRender(() => this.encabezado()?.nativeElement.focus(), { injector: this.injector });
  }

  /** La ida elegida ya no sirve: aviso y vuelta a la lista, sin vuelos elegidos. */
  private async descartarIda(e: EstadoModoViaje): Promise<void> {
    this.noDisponible.set(`El vuelo ${e.ida} ya no está disponible.`);
    await this.navegar(
      { ...e, ida: null, vuelta: null, pagina: 1, filtrosRegreso: { ...FILTROS_REGRESO_VACIOS } },
      { reemplazar: true, conservarAviso: true },
    );
  }

  /** El regreso elegido ya no sirve: aviso y vuelta al paso del regreso con la ida elegida. */
  private async descartarVuelta(e: EstadoModoViaje): Promise<void> {
    this.noDisponible.set(`El vuelo ${e.vuelta} ya no está disponible.`);
    await this.navegar({ ...e, vuelta: null }, { reemplazar: true, conservarAviso: true });
  }
}
