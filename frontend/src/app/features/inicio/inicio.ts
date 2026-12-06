import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import {
  DateAdapter,
  ErrorStateMatcher,
  MAT_DATE_FORMATS,
  MAT_DATE_LOCALE,
} from '@angular/material/core';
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
import { AvisoRecomendaciones } from '../../compartido/aviso-recomendaciones/aviso-recomendaciones';
import { ImagenVuelo } from '../../compartido/imagen-vuelo/imagen-vuelo';
import { PrecioPromocion } from '../../compartido/precio-promocion/precio-promocion';
import { SelectorRuta } from '../../compartido/selector-ruta/selector-ruta';
import { InsigniaTipoVuelo } from '../../compartido/insignia-tipo-vuelo/insignia-tipo-vuelo';
import { mensajeDeError } from '../../core/errores/error-api';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../core/formularios/adaptador-fecha';
import { enfocarPrimerInvalido } from '../../core/formularios/foco';
import { fechaAIso } from '../../core/formularios/validadores';
import { esperarMinimo } from '../../core/navegacion/ir-a-resultados';
import { CRITERIOS_VACIOS, FILTROS_REGRESO_VACIOS, TipoViaje } from '../../core/modelos/busqueda';
import { Ciudad, VueloDestacado } from '../../core/modelos/vuelo';
import { RUTA_BUSCAR_VUELOS, RUTA_INICIO, RUTA_NOTICIAS, rutaFichaVuelo } from '../../core/rutas';
import { RecomendacionesApiService } from '../../core/recomendaciones/recomendaciones-api.service';
import { mostrarAvisosDeSesion } from '../../core/sesion/avisos-sesion';
import { SesionService } from '../../core/sesion/sesion.service';
import { parametrosDeUrl } from '../../core/vuelos/criterios-url';
import { mensajeFueraDeRango, rangoFechasVuelo } from '../../core/vuelos/horizonte';
import {
  esModoViaje,
  estadoModoViaje,
  parametrosModoViaje,
} from '../../core/vuelos/modo-viaje-url';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';

export const MAX_PASAJEROS = 5;

/** `AAAA-MM-DD` a una fecha local (sin desfase de zona horaria); null si no encaja. */
function fechaDeIso(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m === null ? null : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * Inicio público: buscador del flujo 1, los 6 vuelos más recientes y enlaces a la búsqueda y a las
 * noticias. Es el mismo para todos los roles. «Ida y vuelta» pide origen, destino, salida, regreso y
 * pasajeros, y abre `/vuelos?viaje=IDA_Y_VUELTA` con sus parámetros. «Solo ida» no obliga a nada: con
 * origen, destino y fecha abre `/vuelos?viaje=SOLO_IDA`; con alguno vacío abre la búsqueda general
 * (`/vuelos`) solo con lo que se llenó. Los errores aparecen solo al pulsar «Buscar vuelos», en una
 * línea bajo cada campo, y el foco va al primero. Si el inicio se abre con `?viaje=…` («Modificar
 * búsqueda»), el formulario aparece precargado. «Ver todos los vuelos» lleva a la búsqueda general.
 */
@Component({
  selector: 'app-inicio',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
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
    AbrirCalendario,
    Aviso,
    AvisoRecomendaciones,
    ImagenVuelo,
    InsigniaTipoVuelo,
    PrecioPromocion,
    SelectorRuta,
  ],
  providers: [
    { provide: MAT_DATE_LOCALE, useValue: 'es-CO' },
    { provide: DateAdapter, useClass: AdaptadorFecha },
    { provide: MAT_DATE_FORMATS, useValue: FORMATOS_FECHA },
  ],
  templateUrl: './inicio.html',
  styleUrl: './inicio.scss',
})
export class Inicio {
  private readonly api = inject(VuelosApiService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly sesion = inject(SesionService);
  private readonly recomendaciones = inject(RecomendacionesApiService);

  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;
  protected readonly rutaNoticias = RUTA_NOTICIAS;
  protected readonly maxPasajeros = MAX_PASAJEROS;

  /** Primer y último día elegibles: hoy en Colombia y 365 días más. */
  protected readonly rango = rangoFechasVuelo();
  protected readonly mensajeRango = mensajeFueraDeRango(this.rango.max);

  protected readonly formulario = new FormGroup({
    tipoViaje: new FormControl<TipoViaje>('SOLO_IDA', { nonNullable: true }),
    /** Solo ida: un día exacto, opcional */
    fecha: new FormControl<Date | null>(null),
    /** Ida y vuelta: las dos fechas son obligatorias */
    ida: new FormControl<Date | null>(null, Validators.required),
    regreso: new FormControl<Date | null>(null, Validators.required),
  });
  /** Se pulsó «Buscar vuelos» al menos una vez: solo entonces se muestran los errores. */
  protected readonly intentado = signal(false);
  /** Errores de los campos de fecha: solo tras intentar buscar. */
  protected readonly errorAlBuscar: ErrorStateMatcher = {
    isErrorState: (control) => this.intentado() && control?.invalid === true,
  };
  /** «Buscar vuelos» está en curso: el botón muestra la carga antes de abrir la búsqueda. */
  protected readonly buscando = signal(false);
  protected readonly modo = signal<TipoViaje>('SOLO_IDA');
  protected readonly idaYVuelta = computed(() => this.modo() === 'IDA_Y_VUELTA');
  private readonly fechaIda = toSignal(this.formulario.controls.ida.valueChanges, {
    initialValue: null,
  });
  /** Primer día elegible del regreso: el mayor entre hoy y la ida. */
  protected readonly minimoRegreso = computed(() => {
    const ida = this.fechaIda();
    return ida instanceof Date && !Number.isNaN(ida.getTime()) && ida > this.rango.min
      ? ida
      : this.rango.min;
  });
  /** Id de ciudad; vacío = sin elegir (en «Solo ida» se ofrece «Cualquier…»). */
  protected readonly origen = signal('');
  protected readonly destino = signal('');
  protected readonly pasajeros = signal(1);
  protected readonly errorOrigen = computed(() =>
    this.intentado() && this.idaYVuelta() && this.origen() === '' ? 'Elige el origen' : '',
  );
  protected readonly errorDestino = computed(() =>
    this.intentado() && this.idaYVuelta() && this.destino() === '' ? 'Elige el destino' : '',
  );

  protected readonly ciudades = signal<Ciudad[]>([]);
  protected readonly destacados = signal<VueloDestacado[] | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  /** Hay una recomendación nueva sin ver (solo el cliente; si la consulta falla, no se muestra). */
  protected readonly hayRecomendaciones = signal(false);
  private avisoPedido = false;

  constructor() {
    // Tras crear la cuenta de cliente, aviso de una sola vez.
    mostrarAvisosDeSesion();
    this.aplicarModo('SOLO_IDA');
    this.formulario.controls.tipoViaje.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((modo) => this.cambiarModo(modo));
    // Si la ida cambia y queda después del regreso, el regreso se vacía.
    this.formulario.controls.ida.valueChanges.pipe(takeUntilDestroyed()).subscribe((ida) => {
      const regreso = this.formulario.controls.regreso.value;
      if (ida instanceof Date && regreso instanceof Date && regreso < ida) {
        this.formulario.controls.regreso.reset(null);
      }
    });
    this.precargar();
    void this.cargar();
    // Aviso de recomendaciones: solo el cliente lo pide, una vez; un fallo no muestra nada.
    effect(() => {
      if (this.sesion.rol() !== 'CLIENTE' || this.avisoPedido) {
        return;
      }
      untracked(() => {
        this.avisoPedido = true;
        this.recomendaciones.aviso().then(
          (r) => this.hayRecomendaciones.set(r.aviso),
          () => undefined,
        );
      });
    });
    this.api.ciudades().then(
      (lista) => this.ciudades.set(lista),
      () => undefined, // Sin catálogo, el buscador queda vacío; los destacados funcionan igual.
    );
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    try {
      this.destacados.set(await this.api.destacados());
    } catch (err) {
      this.error.set(mensajeDeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  protected borrarFecha(campo: 'fecha' | 'ida' | 'regreso' = 'fecha'): void {
    this.formulario.controls[campo].reset(null);
  }

  /** Solo se validan los campos del modo elegido: los del otro quedan deshabilitados. */
  private aplicarModo(modo: TipoViaje): void {
    this.modo.set(modo);
    const { fecha, ida, regreso } = this.formulario.controls;
    if (modo === 'IDA_Y_VUELTA') {
      fecha.disable({ emitEvent: false });
      ida.enable({ emitEvent: false });
      regreso.enable({ emitEvent: false });
    } else {
      ida.disable({ emitEvent: false });
      regreso.disable({ emitEvent: false });
      fecha.enable({ emitEvent: false });
    }
  }

  /** Al cambiar de modo, la fecha ya elegida pasa al campo del otro modo si este está vacío. */
  private cambiarModo(modo: TipoViaje): void {
    this.intentado.set(false);
    const { fecha, ida } = this.formulario.controls;
    if (modo === 'IDA_Y_VUELTA' && ida.value === null) {
      ida.setValue(fecha.value);
    } else if (modo === 'SOLO_IDA' && fecha.value === null) {
      fecha.setValue(ida.value);
    }
    this.aplicarModo(modo);
  }

  /** Dentro del horizonte de fechas; si no, se descarta. */
  private fechaPermitida(iso: string): Date | null {
    const fecha = fechaDeIso(iso);
    return fecha !== null && fecha >= this.rango.min && fecha <= this.rango.max ? fecha : null;
  }

  /** «Modificar búsqueda» abre el inicio con `?viaje=SOLO_IDA|IDA_Y_VUELTA&...`: precarga el formulario. */
  private precargar(): void {
    const params = this.ruta.snapshot.queryParamMap;
    if (!esModoViaje(params)) {
      return;
    }
    const e = estadoModoViaje(params);
    const ida = this.fechaPermitida(e.fechaIda);
    this.origen.set(e.criterios.origen);
    this.destino.set(e.criterios.destino);
    this.pasajeros.set(e.criterios.pasajeros);
    this.aplicarModo(e.tipoViaje);
    this.formulario.controls.tipoViaje.setValue(e.tipoViaje, { emitEvent: false });
    if (e.tipoViaje === 'SOLO_IDA') {
      this.formulario.controls.fecha.setValue(ida);
      return;
    }
    let regreso = this.fechaPermitida(e.fechaRegreso);
    if (ida !== null && regreso !== null && regreso < ida) {
      regreso = null;
    }
    this.formulario.controls.ida.setValue(ida);
    this.formulario.controls.regreso.setValue(regreso);
  }

  protected cambiarPasajeros(delta: number): void {
    this.pasajeros.update((n) => Math.min(MAX_PASAJEROS, Math.max(1, n + delta)));
  }

  /**
   * «Buscar vuelos». «Ida y vuelta» con algún campo vacío o inválido no navega, muestra los errores y
   * lleva el foco al primero; completo, abre `/vuelos` en el flujo 1. «Solo ida» solo se detiene ante
   * una fecha fuera del rango; con los tres campos llenos abre el flujo 1 y, si falta alguno, la
   * búsqueda general con lo que haya.
   */
  protected buscar(): void {
    if (this.buscando()) {
      return;
    }
    this.intentado.set(true);
    const incompleto = this.origen() === '' || this.destino() === '';
    if (this.formulario.invalid || (this.idaYVuelta() && incompleto)) {
      afterNextRender(
        () => enfocarPrimerInvalido(this.anfitrion.nativeElement.querySelector('form.buscador')!),
        { injector: this.injector },
      );
      return;
    }
    if (!this.idaYVuelta() && (incompleto || this.formulario.controls.fecha.value === null)) {
      this.buscarEnGeneral();
      return;
    }
    const tipoViaje = this.modo();
    const { fecha, ida, regreso } = this.formulario.getRawValue();
    const fechaIda = tipoViaje === 'IDA_Y_VUELTA' ? ida : fecha;
    if (!(fechaIda instanceof Date)) {
      return;
    }
    let fechaRegreso = '';
    if (tipoViaje === 'IDA_Y_VUELTA') {
      if (!(regreso instanceof Date)) {
        return;
      }
      fechaRegreso = fechaAIso(regreso);
    }
    const queryParams = parametrosModoViaje({
      tipoViaje,
      criterios: {
        ...CRITERIOS_VACIOS,
        origen: this.origen(),
        destino: this.destino(),
        pasajeros: this.pasajeros(),
      },
      fechaIda: fechaAIso(fechaIda),
      fechaRegreso,
      orden: 'SALIDA',
      pagina: 1,
      ida: null,
      vuelta: null,
      filtrosRegreso: { ...FILTROS_REGRESO_VACIOS },
    });
    void this.abrirBusqueda(queryParams);
  }

  /** Muestra la carga el tiempo mínimo y abre la búsqueda, que baja sola a los resultados. */
  private async abrirBusqueda(queryParams: Record<string, string>): Promise<void> {
    this.buscando.set(true);
    await esperarMinimo(Promise.resolve());
    const abierta = await this.router.navigate([RUTA_BUSCAR_VUELOS], {
      queryParams,
      state: { irAResultados: true },
    });
    if (!abierta) {
      this.buscando.set(false);
    }
  }

  /** «Solo ida» con campos vacíos: búsqueda general con origen, destino, pasajeros y el día elegido. */
  private buscarEnGeneral(): void {
    const fecha = this.formulario.controls.fecha.value;
    const dia = fecha instanceof Date ? fechaAIso(fecha) : '';
    const queryParams = parametrosDeUrl(
      {
        ...CRITERIOS_VACIOS,
        origen: this.origen(),
        destino: this.destino(),
        pasajeros: this.pasajeros(),
        fechaDesde: dia,
        fechaHasta: dia,
      },
      'SALIDA',
      1,
    );
    void this.abrirBusqueda(queryParams);
  }

  /** Estado de la navegación hacia la ficha: el inicio. */
  protected readonly estadoFicha = { volverA: RUTA_INICIO };

  protected ficha(codigo: number): string {
    return rutaFichaVuelo(codigo);
  }
}
