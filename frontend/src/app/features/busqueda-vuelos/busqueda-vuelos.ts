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
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { ActivatedRoute, Router } from '@angular/router';
import { AbrirCalendario } from '../../compartido/abrir-calendario/abrir-calendario';
import { Aviso } from '../../compartido/aviso/aviso';
import { AvisoProximaIteracion } from '../../compartido/aviso-proxima-iteracion/aviso-proxima-iteracion';
import { PaginadorNumerado } from '../../compartido/paginador-numerado/paginador-numerado';
import { SelectorRuta } from '../../compartido/selector-ruta/selector-ruta';
import { erroresDeCampo, mensajeDeError } from '../../core/errores/error-api';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../core/formularios/adaptador-fecha';
import { fechaAIso } from '../../core/formularios/validadores';
import {
  CRITERIOS_VACIOS,
  CriteriosBusqueda,
  MAX_PASAJEROS_BUSQUEDA,
  OrdenBusqueda,
  PaginaBusqueda,
} from '../../core/modelos/busqueda';
import { Ciudad, formatoPesos } from '../../core/modelos/vuelo';
import { RUTA_BUSCAR_VUELOS } from '../../core/rutas';
import { SesionService } from '../../core/sesion/sesion.service';
import { BusquedaApiService } from '../../core/vuelos/busqueda-api.service';
import {
  estadoDeUrl,
  EstadoUrl,
  fechaVueloAIso,
  paramsDeRegreso,
  parametrosDeUrl,
} from '../../core/vuelos/criterios-url';
import { mensajeFueraDeRango, rangoFechasVuelo } from '../../core/vuelos/horizonte';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';
import { FiltroDesplegable } from './filtro-desplegable/filtro-desplegable';
import { TarjetaResultado } from './tarjeta-resultado/tarjeta-resultado';

type CajaFiltro = 'hora' | 'precio' | 'clase' | 'tipo' | 'duracion' | 'codigo';

const ENTERO = /^\d{1,15}$/;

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

function enteroODefecto(texto: string): number | null {
  return ENTERO.test(texto.trim()) ? Number(texto.trim()) : null;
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
    MatRadioButton,
    MatRadioGroup,
    Aviso,
    AbrirCalendario,
    AvisoProximaIteracion,
    FiltroDesplegable,
    PaginadorNumerado,
    SelectorRuta,
    TarjetaResultado,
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

  // --- Cajas de «Filtrar por» (borrador de cada panel) ---
  protected readonly filtros = new FormGroup({
    horaDesde: new FormControl('', { nonNullable: true }),
    horaHasta: new FormControl('', { nonNullable: true }),
    precio: new FormControl('', { nonNullable: true }),
    clase: new FormControl('', { nonNullable: true }),
    tipo: new FormControl('', { nonNullable: true }),
    duracion: new FormControl('', { nonNullable: true }),
    codigo: new FormControl('', { nonNullable: true }),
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

  protected readonly conteo = computed(() => {
    const p = this.pagina();
    if (p === null) {
      return '';
    }
    if (p.total > p.tamano) {
      const primero = (p.pagina - 1) * p.tamano + 1;
      const ultimo = Math.min(p.total, p.pagina * p.tamano);
      return `Mostrando ${primero}–${ultimo} de ${p.total} vuelos`;
    }
    return p.total === 1 ? '1 vuelo encontrado' : `${p.total} vuelos encontrados`;
  });

  protected readonly etiquetas = computed<Record<CajaFiltro, string | null>>(() => {
    const c = this.estado().criterios;
    let hora: string | null = null;
    if (c.horaDesde !== '' && c.horaHasta !== '') {
      hora = `Hora: ${c.horaDesde}–${c.horaHasta}`;
    } else if (c.horaDesde !== '') {
      hora = `Hora: desde ${c.horaDesde}`;
    } else if (c.horaHasta !== '') {
      hora = `Hora: hasta ${c.horaHasta}`;
    }
    return {
      hora,
      precio: c.precioMaximo === null ? null : `Precio: hasta ${formatoPesos(c.precioMaximo)}`,
      clase: c.clase === null ? null : `Clase: ${c.clase === 'PRIMERA' ? 'Primera' : 'Económica'}`,
      tipo:
        c.tipo === null ? null : `Tipo: ${c.tipo === 'NACIONAL' ? 'Nacional' : 'Internacional'}`,
      duracion: c.duracionMaxima === null ? null : `Duración: hasta ${c.duracionMaxima} h`,
      codigo: c.codigo === null ? null : `Código: ${c.codigo}`,
    };
  });

  protected readonly ordenPrecio = computed(() => {
    const o = this.estado().orden;
    return o === 'SALIDA' ? null : o;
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
      untracked(() => {
        this.sincronizar(estado.criterios);
        void this.alCambiarEstado(estado);
      });
    });
  }

  // ---------------------------------------------------------------- URL ↔ pantalla

  /** Copia los criterios de la URL a la fila principal y a las cajas. */
  private sincronizar(c: CriteriosBusqueda): void {
    this.origen.set(c.origen);
    this.destino.set(c.destino);
    this.pasajeros.set(c.pasajeros);
    this.fechas.reset({ desde: fechaDeIso(c.fechaDesde), hasta: fechaDeIso(c.fechaHasta) });
    this.restaurar('hora', c);
    this.restaurar('precio', c);
    this.restaurar('clase', c);
    this.restaurar('tipo', c);
    this.restaurar('duracion', c);
    this.restaurar('codigo', c);
  }

  /** Deja los campos de una caja con lo que hay en la URL (al cerrarla sin aplicar). */
  private restaurar(caja: CajaFiltro, c: CriteriosBusqueda): void {
    const f = this.filtros.controls;
    switch (caja) {
      case 'hora':
        f.horaDesde.setValue(c.horaDesde);
        f.horaHasta.setValue(c.horaHasta);
        break;
      case 'precio':
        f.precio.setValue(c.precioMaximo === null ? '' : String(c.precioMaximo));
        break;
      case 'clase':
        f.clase.setValue(c.clase ?? '');
        break;
      case 'tipo':
        f.tipo.setValue(c.tipo ?? '');
        break;
      case 'duracion':
        f.duracion.setValue(c.duracionMaxima === null ? '' : String(c.duracionMaxima));
        break;
      case 'codigo':
        f.codigo.setValue(c.codigo === null ? '' : String(c.codigo));
        break;
    }
  }

  protected descartar(caja: CajaFiltro): void {
    this.restaurar(caja, this.estado().criterios);
  }

  protected limpiarCaja(caja: CajaFiltro): void {
    this.restaurar(caja, CRITERIOS_VACIOS);
  }

  /** Criterios según la pantalla: la fila principal y todas las cajas. */
  private criteriosDePantalla(): CriteriosBusqueda {
    const f = this.filtros.getRawValue();
    const { desde, hasta } = this.fechas.getRawValue();
    const iso = (d: Date | null) =>
      d instanceof Date && !Number.isNaN(d.getTime()) ? fechaAIso(d) : '';
    return {
      origen: this.origen(),
      destino: this.destino(),
      fechaDesde: iso(desde),
      fechaHasta: iso(hasta),
      horaDesde: f.horaDesde,
      horaHasta: f.horaHasta,
      precioMaximo: enteroODefecto(f.precio),
      clase: f.clase === 'ECONOMICA' || f.clase === 'PRIMERA' ? f.clase : null,
      tipo: f.tipo === 'NACIONAL' || f.tipo === 'INTERNACIONAL' ? f.tipo : null,
      duracionMaxima: enteroODefecto(f.duracion),
      pasajeros: this.pasajeros(),
      codigo: enteroODefecto(f.codigo),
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

  /** «Buscar vuelos»: aplica la fila principal (y las cajas) y vuelve a la página 1. */
  protected buscar(): void {
    this.fechas.markAllAsTouched();
    if (this.fechas.invalid) {
      return;
    }
    this.buscarConPantalla();
  }

  private buscarConPantalla(): void {
    const criterios = this.criteriosDePantalla();
    const actual = this.estado();
    // El aviso de regreso solo vale mientras la ruta sea la del regreso.
    const sigueElRegreso =
      criterios.origen === actual.criterios.origen &&
      criterios.destino === actual.criterios.destino;
    void this.navegar(criterios, actual.orden, 1, sigueElRegreso ? actual.regreso : null);
  }

  protected aplicarCaja(): void {
    if (this.fechas.invalid) {
      this.fechas.markAllAsTouched();
      return;
    }
    this.buscarConPantalla();
  }

  protected quitarCaja(caja: CajaFiltro): void {
    this.limpiarCaja(caja);
    this.aplicarCaja();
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

  // ---------------------------------------------------------------- Validación de las cajas

  protected readonly validarHora = (): string | null => {
    const { horaDesde, horaHasta } = this.filtros.getRawValue();
    return horaDesde !== '' && horaHasta !== '' && horaHasta < horaDesde
      ? 'La hora final no puede ser anterior a la inicial.'
      : null;
  };

  protected readonly validarPrecio = (): string | null =>
    this.validarEntero(
      this.filtros.controls.precio.value,
      1,
      99_999_999,
      'Escribe el precio máximo como un número entero de 1 a 99.999.999.',
    );

  protected readonly validarDuracion = (): string | null =>
    this.validarEntero(
      this.filtros.controls.duracion.value,
      1,
      24,
      'La duración máxima es un número entero de horas, de 1 a 24.',
    );

  protected readonly validarCodigo = (): string | null =>
    this.validarEntero(
      this.filtros.controls.codigo.value,
      1,
      999_999_999,
      'El código del vuelo es un número entero positivo.',
    );

  private validarEntero(
    texto: string,
    minimo: number,
    maximo: number,
    mensaje: string,
  ): string | null {
    if (texto.trim() === '') {
      return null;
    }
    const n = enteroODefecto(texto);
    return n !== null && n >= minimo && n <= maximo ? null : mensaje;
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
