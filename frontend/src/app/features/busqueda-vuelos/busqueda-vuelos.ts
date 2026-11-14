import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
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
import { ActivatedRoute, Router } from '@angular/router';
import { AbrirCalendario } from '../../compartido/abrir-calendario/abrir-calendario';
import { Aviso } from '../../compartido/aviso/aviso';
import { AvisoProximaIteracion } from '../../compartido/aviso-proxima-iteracion/aviso-proxima-iteracion';
import { SelectorRuta } from '../../compartido/selector-ruta/selector-ruta';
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
import { Ciudad } from '../../core/modelos/vuelo';
import { RUTA_BUSCAR_VUELOS } from '../../core/rutas';
import { SesionService } from '../../core/sesion/sesion.service';
import { BusquedaApiService } from '../../core/vuelos/busqueda-api.service';
import { esModoIdaYVuelta } from '../../core/vuelos/ida-y-vuelta-url';
import {
  estadoDeUrl,
  EstadoUrl,
  fechaVueloAIso,
  paramsDeRegreso,
  parametrosDeUrl,
} from '../../core/vuelos/criterios-url';
import { mensajeFueraDeRango, rangoFechasVuelo } from '../../core/vuelos/horizonte';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';
import { FiltrosBusqueda } from './filtros-busqueda/filtros-busqueda';
import { IdaYVuelta } from './ida-y-vuelta/ida-y-vuelta';
import { ListaResultados } from './lista-resultados/lista-resultados';

/** `AAAA-MM-DD` a una fecha local (sin desfase de zona horaria). */
function fechaDeIso(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m === null ? null : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * Mensaje del error de la búsqueda. Si el 400 señala una fecha (`fechaDesde` o `fechaHasta`,
 * U13), se muestra el mensaje de ese campo, que dice qué corregir.
 */
function mensajeDeBusqueda(err: unknown): string {
  const delCampo = erroresDeCampo(err).find(
    (e) => (e.campo === 'fechaDesde' || e.campo === 'fechaHasta') && e.mensaje.trim() !== '',
  );
  return delCampo === undefined ? mensajeDeError(err) : delCampo.mensaje;
}

/**
 * Búsqueda pública de vuelos, `/vuelos` (HU-14). Los criterios, el orden y la página viven en la
 * URL: cada acción navega con los parámetros nuevos y la pantalla reacciona a `queryParamMap`
 * (volver atrás y recargar funcionan). `?regreso=<codigo>` invierte la ruta de ese vuelo.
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
    MatSuffix,
    Aviso,
    AbrirCalendario,
    AvisoProximaIteracion,
    FiltrosBusqueda,
    SelectorRuta,
    IdaYVuelta,
    ListaResultados,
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
  private readonly sesion = inject(SesionService);

  protected readonly maxPasajeros = MAX_PASAJEROS_BUSQUEDA;
  protected readonly rol = this.sesion.rol;

  private readonly parametros = toSignal(this.ruta.queryParamMap, { requireSync: true });
  /** Criterios, orden y página tal como están en la URL. */
  /** `viaje=IDA_Y_VUELTA`: lo atiende `IdaYVuelta`; esta pantalla no consulta. */
  protected readonly modoIdaYVuelta = computed(() => esModoIdaYVuelta(this.parametros()));
  protected readonly estado = computed<EstadoUrl>(() => estadoDeUrl(this.parametros()));
  /** URL de esta búsqueda tal como está: a ella vuelve la ficha (U14). */
  protected readonly urlActual = computed(() => {
    const e = this.estado();
    return this.router.serializeUrl(
      this.router.createUrlTree([RUTA_BUSCAR_VUELOS], {
        queryParams: parametrosDeUrl(e.criterios, e.orden, e.pagina, e.regreso),
      }),
    );
  });

  protected readonly ciudades = signal<Ciudad[]>([]);
  private catalogo: Promise<Ciudad[]> | null = null;

  // --- Fila principal ---
  protected readonly origen = signal('');
  protected readonly destino = signal('');
  protected readonly pasajeros = signal(1);
  /** Primer y último día elegibles: hoy en Colombia y 365 días más (U13). */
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

  // --- Regreso ---
  protected readonly regreso = signal<{ codigo: number; origen: string; destino: string } | null>(
    null,
  );
  /** Código de `?regreso=` que no existe: se avisa y se busca con el resto. */
  protected readonly regresoInvalido = signal<string | null>(null);

  private secuencia = 0;

  protected readonly titulo = computed(() => {
    const { origen, destino } = this.estado().criterios;
    const nombre = (id: string) => this.ciudades().find((c) => c.id === id)?.nombre ?? '';
    return origen !== '' && destino !== '' && nombre(origen) !== '' && nombre(destino) !== ''
      ? `Ida: ${nombre(origen)} a ${nombre(destino)}`
      : 'Ida:';
  });

  constructor() {
    this.catalogo = this.vuelosApi.ciudades().then(
      (lista) => {
        this.ciudades.set(lista);
        return lista;
      },
      () => [],
    );
    effect(() => {
      const estado = this.estado();
      if (this.modoIdaYVuelta()) {
        return;
      }
      untracked(() => {
        this.sincronizar(estado.criterios);
        void this.alCambiarEstado(estado);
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
    regreso: string | null,
    reemplazar = false,
  ): Promise<boolean> {
    return this.router.navigate([RUTA_BUSCAR_VUELOS], {
      queryParams: parametrosDeUrl(criterios, orden, pagina, regreso),
      replaceUrl: reemplazar,
    });
  }

  // ---------------------------------------------------------------- Acciones

  /** «Buscar vuelos»: aplica la fila principal (con los filtros de la URL) y vuelve a la página 1. */
  protected buscar(): void {
    this.fechas.markAllAsTouched();
    if (this.fechas.invalid) {
      return;
    }
    this.buscarConPantalla(this.estado().criterios);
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
    const criterios = this.criteriosDePantalla(filtros);
    const actual = this.estado();
    // El aviso de regreso solo vale mientras la ruta sea la del regreso.
    const sigueElRegreso =
      criterios.origen === actual.criterios.origen &&
      criterios.destino === actual.criterios.destino;
    void this.navegar(criterios, actual.orden, 1, sigueElRegreso ? actual.regreso : null);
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

  protected limpiarFiltros(): void {
    this.regresoInvalido.set(null);
    this.sincronizar(CRITERIOS_VACIOS);
    void this.router.navigate([RUTA_BUSCAR_VUELOS]);
  }

  protected cambiarPasajeros(delta: number): void {
    this.pasajeros.update((n) => Math.min(MAX_PASAJEROS_BUSQUEDA, Math.max(1, n + delta)));
  }

  /** «Ordenar por»: Salida, o Precio (el segundo clic invierte el sentido). */
  protected ordenar(por: 'SALIDA' | 'PRECIO'): void {
    const { criterios, orden, regreso } = this.estado();
    let nuevo: OrdenBusqueda = 'SALIDA';
    if (por === 'PRECIO') {
      nuevo = orden === 'PRECIO_ASC' ? 'PRECIO_DESC' : 'PRECIO_ASC';
    }
    void this.navegar(criterios, nuevo, 1, regreso);
  }

  protected cambiarPagina(pagina: number): void {
    const { criterios, orden, regreso } = this.estado();
    void this.navegar(criterios, orden, pagina, regreso);
  }

  protected buscarRegreso(codigo: number): void {
    void this.router.navigate([RUTA_BUSCAR_VUELOS], {
      queryParams: paramsDeRegreso(this.estado().criterios, codigo),
    });
  }

  protected reintentar(): void {
    void this.alCambiarEstado(this.estado());
  }

  // ---------------------------------------------------------------- Carga y regreso

  private catalogoDeCiudades(): Promise<Ciudad[]> {
    return this.catalogo ?? Promise.resolve([]);
  }

  /** Se ejecuta con cada cambio de la URL: resuelve el regreso si hace falta y busca. */
  private async alCambiarEstado(estado: EstadoUrl): Promise<void> {
    const mia = ++this.secuencia;
    this.error.set(null);
    if (estado.regreso === null) {
      this.regreso.set(null);
      await this.consultar(estado, mia);
      return;
    }
    this.regresoInvalido.set(null);
    const codigo = /^\d{1,9}$/.test(estado.regreso) ? Number(estado.regreso) : 0;
    if (codigo === 0) {
      await this.descartarRegreso(estado);
      return;
    }
    const sinRuta = estado.criterios.origen === '' && estado.criterios.destino === '';
    // Hace falta la ficha para el aviso y, si la URL no trae ruta, para invertirla.
    if (sinRuta || this.regreso()?.codigo !== codigo) {
      this.cargando.set(true);
      try {
        const ficha = await this.vuelosApi.ficha(String(codigo));
        if (mia !== this.secuencia) {
          return;
        }
        this.regreso.set({ codigo, origen: ficha.origen, destino: ficha.destino });
        if (sinRuta) {
          await this.invertir(estado, ficha.origen, ficha.destino, ficha.llegada.fecha, mia);
          return;
        }
      } catch (err) {
        if (mia !== this.secuencia) {
          return;
        }
        if (err instanceof HttpErrorResponse && err.status === 404) {
          await this.descartarRegreso(estado);
        } else {
          this.cargando.set(false);
          this.error.set(mensajeDeError(err));
        }
        return;
      }
    }
    await this.consultar(estado, mia);
  }

  /** Cambia la URL a la ruta invertida y la fecha de llegada del vuelo de ida. */
  private async invertir(
    estado: EstadoUrl,
    origenIda: string,
    destinoIda: string,
    llegada: string,
    mia: number,
  ): Promise<void> {
    const ciudades = await this.catalogoDeCiudades();
    if (mia !== this.secuencia) {
      return;
    }
    const idDeOrigenIda = ciudades.find((c) => c.nombre === origenIda)?.id;
    const idDeDestinoIda = ciudades.find((c) => c.nombre === destinoIda)?.id;
    if (idDeOrigenIda === undefined || idDeDestinoIda === undefined) {
      await this.descartarRegreso(estado);
      return;
    }
    const criterios: CriteriosBusqueda = {
      ...estado.criterios,
      origen: idDeDestinoIda,
      destino: idDeOrigenIda,
      fechaDesde: fechaVueloAIso(llegada),
      fechaHasta: '',
      codigo: null,
    };
    await this.navegar(criterios, estado.orden, 1, estado.regreso, true);
  }

  /** `?regreso=` no corresponde a un vuelo: avisa y busca con lo que quede en la URL. */
  private async descartarRegreso(estado: EstadoUrl): Promise<void> {
    this.regreso.set(null);
    this.regresoInvalido.set(estado.regreso);
    await this.navegar(estado.criterios, estado.orden, estado.pagina, null, true);
  }

  private async consultar(estado: EstadoUrl, mia: number): Promise<void> {
    this.cargando.set(true);
    try {
      const pagina = await this.busqueda.buscar(estado.criterios, estado.orden, estado.pagina);
      if (mia === this.secuencia) {
        this.pagina.set(pagina);
        this.cargando.set(false);
      }
    } catch (err) {
      if (mia === this.secuencia) {
        this.error.set(mensajeDeBusqueda(err));
        this.cargando.set(false);
      }
    }
  }
}
