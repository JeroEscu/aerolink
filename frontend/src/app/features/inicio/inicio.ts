import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AbrirCalendario } from '../../compartido/abrir-calendario/abrir-calendario';
import { Aviso } from '../../compartido/aviso/aviso';
import { ImagenVuelo } from '../../compartido/imagen-vuelo/imagen-vuelo';
import { PrecioPromocion } from '../../compartido/precio-promocion/precio-promocion';
import { SelectorRuta } from '../../compartido/selector-ruta/selector-ruta';
import { InsigniaTipoVuelo } from '../../compartido/insignia-tipo-vuelo/insignia-tipo-vuelo';
import { mensajeDeError } from '../../core/errores/error-api';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../core/formularios/adaptador-fecha';
import { fechaAIso } from '../../core/formularios/validadores';
import { CRITERIOS_VACIOS, TipoViaje } from '../../core/modelos/busqueda';
import { Ciudad, VueloDestacado } from '../../core/modelos/vuelo';
import { RUTA_BUSCAR_VUELOS, RUTA_INICIO, RUTA_NOTICIAS, rutaFichaVuelo } from '../../core/rutas';
import { mostrarAvisosDeSesion } from '../../core/sesion/avisos-sesion';
import { mensajeFueraDeRango, rangoFechasVuelo } from '../../core/vuelos/horizonte';
import {
  esModoIdaYVuelta,
  estadoIdaYVuelta,
  parametrosIdaYVuelta,
} from '../../core/vuelos/ida-y-vuelta-url';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';

export const MAX_PASAJEROS = 5;

/** `AAAA-MM-DD` a una fecha local (sin desfase de zona horaria); null si no encaja. */
function fechaDeIso(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m === null ? null : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * Inicio público (AP-V1): buscador compacto (con «Cualquier origen» y «Cualquier destino»), los 6
 * vuelos más recientes y enlaces a la búsqueda y a las noticias. Es el mismo para todos los roles.
 * El buscador lleva a `/vuelos` con sus parámetros. Con «Ida y vuelta» pide las dos fechas y abre
 * el paso 1 (U12); si el inicio se abre con `?viaje=IDA_Y_VUELTA&...` («Modificar búsqueda»), el
 * formulario aparece precargado.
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
    MatSuffix,
    AbrirCalendario,
    Aviso,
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

  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;
  protected readonly rutaNoticias = RUTA_NOTICIAS;
  protected readonly maxPasajeros = MAX_PASAJEROS;

  /** Primer y último día elegibles: hoy en Colombia y 365 días más (U13). */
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
  /** Id de ciudad; vacío = «Cualquier origen» / «Cualquier destino». */
  protected readonly origen = signal('');
  protected readonly destino = signal('');
  protected readonly pasajeros = signal(1);

  protected readonly ciudades = signal<Ciudad[]>([]);
  protected readonly destacados = signal<VueloDestacado[] | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // Tras crear la cuenta de cliente, aviso de una sola vez (HU-1.7).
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
    const { fecha, ida } = this.formulario.controls;
    if (modo === 'IDA_Y_VUELTA' && ida.value === null) {
      ida.setValue(fecha.value);
    } else if (modo === 'SOLO_IDA' && fecha.value === null) {
      fecha.setValue(ida.value);
    }
    this.aplicarModo(modo);
  }

  /** Dentro del horizonte de U13; si no, se descarta. */
  private fechaPermitida(iso: string): Date | null {
    const fecha = fechaDeIso(iso);
    return fecha !== null && fecha >= this.rango.min && fecha <= this.rango.max ? fecha : null;
  }

  /** «Modificar búsqueda» abre el inicio con `?viaje=IDA_Y_VUELTA&...`: precarga el formulario. */
  private precargar(): void {
    const params = this.ruta.snapshot.queryParamMap;
    if (!esModoIdaYVuelta(params)) {
      return;
    }
    const e = estadoIdaYVuelta(params);
    const ida = this.fechaPermitida(e.fechaIda);
    let regreso = this.fechaPermitida(e.fechaRegreso);
    if (ida !== null && regreso !== null && regreso < ida) {
      regreso = null;
    }
    this.origen.set(e.criterios.origen);
    this.destino.set(e.criterios.destino);
    this.pasajeros.set(e.criterios.pasajeros);
    this.aplicarModo('IDA_Y_VUELTA');
    this.formulario.controls.tipoViaje.setValue('IDA_Y_VUELTA', { emitEvent: false });
    this.formulario.controls.ida.setValue(ida);
    this.formulario.controls.regreso.setValue(regreso);
  }

  protected cambiarPasajeros(delta: number): void {
    this.pasajeros.update((n) => Math.min(MAX_PASAJEROS, Math.max(1, n + delta)));
  }

  /**
   * Lleva a `/vuelos` con los criterios en la URL. La fecha del inicio es un día exacto: viaja como
   * `fechaDesde` y `fechaHasta` iguales (Clarificación 3).
   */
  protected buscar(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    if (this.idaYVuelta()) {
      this.buscarIdaYVuelta();
      return;
    }
    const { fecha } = this.formulario.getRawValue();
    const queryParams: Record<string, string> = {};
    if (this.origen() !== '') {
      queryParams['origen'] = this.origen();
    }
    if (this.destino() !== '') {
      queryParams['destino'] = this.destino();
    }
    if (fecha instanceof Date && !Number.isNaN(fecha.getTime())) {
      queryParams['fechaDesde'] = fechaAIso(fecha);
      queryParams['fechaHasta'] = queryParams['fechaDesde'];
    }
    queryParams['pasajeros'] = String(this.pasajeros());
    void this.router.navigate([RUTA_BUSCAR_VUELOS], { queryParams });
  }

  /** Ida y vuelta: abre el paso 1 de `/vuelos` con las dos fechas (U12). */
  private buscarIdaYVuelta(): void {
    const { ida, regreso } = this.formulario.getRawValue();
    if (!(ida instanceof Date) || !(regreso instanceof Date)) {
      return;
    }
    const queryParams = parametrosIdaYVuelta({
      criterios: {
        ...CRITERIOS_VACIOS,
        origen: this.origen(),
        destino: this.destino(),
        pasajeros: this.pasajeros(),
      },
      fechaIda: fechaAIso(ida),
      fechaRegreso: fechaAIso(regreso),
      orden: 'SALIDA',
      pagina: 1,
      ida: null,
      vuelta: null,
    });
    void this.router.navigate([RUTA_BUSCAR_VUELOS], { queryParams });
  }

  /** Estado de la navegación hacia la ficha: el inicio (U14). */
  protected readonly estadoFicha = { volverA: RUTA_INICIO };

  protected ficha(codigo: number): string {
    return rutaFichaVuelo(codigo);
  }
}
