import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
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
  EstadoIdaYVuelta,
  FiltrosAplicados,
  OrdenBusqueda,
  PaginaBusqueda,
  PasoIdaYVuelta,
  ResultadoBusqueda,
} from '../../../core/modelos/busqueda';
import { Ciudad } from '../../../core/modelos/vuelo';
import { RUTA_BUSCAR_VUELOS, RUTA_INICIO } from '../../../core/rutas';
import { SesionService } from '../../../core/sesion/sesion.service';
import { BusquedaApiService } from '../../../core/vuelos/busqueda-api.service';
import {
  busquedaCompleta,
  consultaIda,
  consultaIdaElegida,
  consultaRegreso,
  consultaRegresoElegido,
  estadoIdaYVuelta,
  parametrosIdaYVuelta,
  parametrosInicio,
  pasoDe,
} from '../../../core/vuelos/ida-y-vuelta-url';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import { FiltrosBusqueda } from '../filtros-busqueda/filtros-busqueda';
import { ListaResultados } from '../lista-resultados/lista-resultados';
import { TarjetaResultado } from '../tarjeta-resultado/tarjeta-resultado';

const CAMPOS_CON_MENSAJE = ['fechaDesde', 'fechaHasta', 'fechaRegreso', 'regresoDe'];

/** Si el 400 señala una fecha o el vuelo de ida, se muestra el mensaje de ese campo (A3.5 de la 012). */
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
 * Búsqueda de ida y vuelta dentro de `/vuelos` (feature 013, U12): paso 1 «Elige tu vuelo de ida»,
 * paso 2 «Elige tu vuelo de regreso» y «Resumen de tu viaje», sin reservar ni comprar. Todo el
 * estado vive en la URL (`viaje=IDA_Y_VUELTA`, ver `ida-y-vuelta-url.ts`): cada acción navega y la
 * pantalla reacciona a `queryParamMap`, así recargar, Atrás y la ficha conservan el estado. Los
 * vuelos elegidos se comprueban con la propia búsqueda (`codigo`, `tamano=1`) al abrir el paso 2 y
 * el resumen; si ya no sirven, se avisa y se vuelve al paso de ese vuelo.
 */
@Component({
  selector: 'app-ida-y-vuelta',
  imports: [
    MatButton,
    MatIcon,
    MatProgressBar,
    Aviso,
    AvisoProximaIteracion,
    FiltrosBusqueda,
    ListaResultados,
    TarjetaResultado,
  ],
  templateUrl: './ida-y-vuelta.html',
  styleUrl: './ida-y-vuelta.scss',
})
export class IdaYVuelta {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly busqueda = inject(BusquedaApiService);
  private readonly vuelosApi = inject(VuelosApiService);
  private readonly sesion = inject(SesionService);

  protected readonly rol = this.sesion.rol;

  private readonly parametros = toSignal(this.ruta.queryParamMap, { requireSync: true });
  protected readonly estado = computed<EstadoIdaYVuelta>(() => estadoIdaYVuelta(this.parametros()));
  protected readonly completa = computed(() => busquedaCompleta(this.estado()));
  protected readonly paso = computed<PasoIdaYVuelta>(() => pasoDe(this.estado()));
  /** URL de este estado tal como está: a ella vuelve la ficha (U14). */
  protected readonly urlActual = computed(() =>
    this.router.serializeUrl(
      this.router.createUrlTree([RUTA_BUSCAR_VUELOS], {
        queryParams: parametrosIdaYVuelta(this.estado()),
      }),
    ),
  );

  protected readonly titulo = computed(() => {
    switch (this.paso()) {
      case 'IDA':
        return 'Elige tu vuelo de ida';
      case 'REGRESO':
        return 'Elige tu vuelo de regreso';
      default:
        return 'Resumen de tu viaje';
    }
  });

  private readonly ciudades = signal<Ciudad[]>([]);

  /** «Ida y vuelta · Bogotá → Medellín · Ida 01/12/2026 · Regreso 05/12/2026 · 2 pasajeros». */
  protected readonly resumenBusqueda = computed(() => {
    const e = this.estado();
    const nombre = (id: string, vacio: string) =>
      id === '' ? vacio : (this.ciudades().find((c) => c.id === id)?.nombre ?? '');
    const origen = nombre(e.criterios.origen, 'Cualquier origen');
    const destino = nombre(e.criterios.destino, 'Cualquier destino');
    const n = e.criterios.pasajeros;
    return [
      'Ida y vuelta',
      `${origen} → ${destino}`,
      `Ida ${textoDeFecha(e.fechaIda)}`,
      `Regreso ${textoDeFecha(e.fechaRegreso)}`,
      n === 1 ? '1 pasajero' : `${n} pasajeros`,
    ].join(' · ');
  });

  protected readonly hayFiltros = computed(() => {
    const c = this.estado().criterios;
    return (
      c.horaDesde !== '' ||
      c.horaHasta !== '' ||
      c.precioMaximo !== null ||
      c.clase !== null ||
      c.tipo !== null ||
      c.duracionMaxima !== null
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

  private secuencia = 0;
  private pasoCargado: PasoIdaYVuelta | null = null;

  constructor() {
    this.vuelosApi.ciudades().then(
      (lista) => this.ciudades.set(lista),
      () => undefined, // Sin catálogo, el resumen muestra la ruta sin nombres.
    );
    effect(() => {
      const estado = this.estado();
      untracked(() => void this.cargar(estado));
    });
  }

  // ---------------------------------------------------------------- Navegación

  private navegar(
    estado: EstadoIdaYVuelta,
    opciones: { reemplazar?: boolean; conservarAviso?: boolean } = {},
  ): Promise<boolean> {
    if (opciones.conservarAviso !== true) {
      this.noDisponible.set(null);
    }
    return this.router.navigate([RUTA_BUSCAR_VUELOS], {
      queryParams: parametrosIdaYVuelta(estado),
      replaceUrl: opciones.reemplazar === true,
    });
  }

  /** «Elegir ida» / «Elegir regreso» según el paso. */
  protected elegir(codigo: number): void {
    const e = this.estado();
    if (this.paso() === 'IDA') {
      void this.navegar({ ...e, ida: codigo, vuelta: null, pagina: 1 });
    } else {
      void this.navegar({ ...e, vuelta: codigo });
    }
  }

  protected cambiarIda(): void {
    void this.navegar({ ...this.estado(), ida: null, vuelta: null, pagina: 1 });
  }

  protected cambiarRegreso(): void {
    void this.navegar({ ...this.estado(), vuelta: null });
  }

  protected modificarBusqueda(): void {
    void this.router.navigate([RUTA_INICIO], { queryParams: parametrosInicio(this.estado()) });
  }

  protected alAplicarFiltros(f: FiltrosAplicados): void {
    const e = this.estado();
    void this.navegar({
      ...e,
      criterios: { ...e.criterios, ...f, codigo: null },
      pagina: 1,
    });
  }

  /** Clarificación 8: quita solo hora, precio, clase, tipo y duración. */
  protected limpiarFiltros(): void {
    const e = this.estado();
    void this.navegar({
      ...e,
      criterios: {
        ...e.criterios,
        horaDesde: CRITERIOS_VACIOS.horaDesde,
        horaHasta: CRITERIOS_VACIOS.horaHasta,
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
    void this.cargar(this.estado());
  }

  // ---------------------------------------------------------------- Carga

  private async cargar(e: EstadoIdaYVuelta): Promise<void> {
    const mia = ++this.secuencia;
    this.error.set(null);
    if (!busquedaCompleta(e)) {
      // No se consulta: se avisa y se ofrece «Modificar búsqueda».
      this.pagina.set(null);
      this.cargando.set(false);
      return;
    }
    const paso = pasoDe(e);
    if (paso !== this.pasoCargado) {
      this.pasoCargado = paso;
      this.pagina.set(null);
      this.vueloIda.set(null);
      this.vueloVuelta.set(null);
    }
    this.cargando.set(true);
    try {
      if (paso === 'IDA') {
        const pagina = await this.busqueda.consultar(consultaIda(e));
        if (mia === this.secuencia) {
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
        this.vueloIda.set(ida.elementos[0]);
        this.pagina.set(regreso);
      } else {
        const [ida, vuelta] = await Promise.all([
          this.busqueda.consultar(consultaIdaElegida(e)),
          this.busqueda.consultar(consultaRegresoElegido(e)),
        ]);
        if (mia !== this.secuencia) {
          return;
        }
        if (ida.elementos.length === 0) {
          await this.descartarIda(e);
          return;
        }
        if (vuelta.elementos.length === 0) {
          await this.descartarVuelta(e);
          return;
        }
        this.vueloIda.set(ida.elementos[0]);
        this.vueloVuelta.set(vuelta.elementos[0]);
      }
    } catch (err) {
      if (mia === this.secuencia) {
        this.error.set(mensajeDeBusqueda(err));
      }
    } finally {
      if (mia === this.secuencia) {
        this.cargando.set(false);
      }
    }
  }

  /** La ida elegida ya no sirve: aviso y vuelta al paso 1, sin vuelos elegidos. */
  private async descartarIda(e: EstadoIdaYVuelta): Promise<void> {
    this.noDisponible.set(`El vuelo ${e.ida} ya no está disponible.`);
    await this.navegar(
      { ...e, ida: null, vuelta: null, pagina: 1 },
      { reemplazar: true, conservarAviso: true },
    );
  }

  /** El regreso elegido ya no sirve: aviso y vuelta al paso 2 con la ida elegida. */
  private async descartarVuelta(e: EstadoIdaYVuelta): Promise<void> {
    this.noDisponible.set(`El vuelo ${e.vuelta} ya no está disponible.`);
    await this.navegar({ ...e, vuelta: null }, { reemplazar: true, conservarAviso: true });
  }
}
