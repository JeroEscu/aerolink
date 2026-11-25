import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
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
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import {
  debounceTime,
  distinctUntilChanged,
  from,
  map,
  merge,
  Observable,
  of,
  skip,
  startWith,
  switchMap,
} from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AbrirCalendario } from '../../../compartido/abrir-calendario/abrir-calendario';
import { Aviso } from '../../../compartido/aviso/aviso';
import { ImagenVuelo } from '../../../compartido/imagen-vuelo/imagen-vuelo';
import { InsigniaTipoVuelo } from '../../../compartido/insignia-tipo-vuelo/insignia-tipo-vuelo';
import { SelectorImagenVuelo } from '../../../compartido/selector-imagen-vuelo/selector-imagen-vuelo';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../../core/formularios/adaptador-fecha';
import { ErroresServidor } from '../../../core/formularios/errores-servidor';
import { enfocarPrimerInvalido } from '../../../core/formularios/foco';
import { fechaAIso, mensajeDeErrores } from '../../../core/formularios/validadores';
import {
  CalculoVuelo,
  Ciudad,
  DatosCalculo,
  formatoDuracion,
  formatoPesos,
  HoraVuelo,
  TipoVuelo,
  VueloProgramado,
} from '../../../core/modelos/vuelo';
import { RUTA_VUELOS_ADMIN } from '../../../core/rutas';
import {
  ciudadesDeDestino,
  ciudadesDeOrigen,
  destinoSigueValido,
} from '../../../core/vuelos/ciudades-por-tipo';
import { mensajeFueraDeRango, rangoFechasVuelo } from '../../../core/vuelos/horizonte';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import {
  conMiles,
  costoValido,
  digitosDeCosto,
  primeraNoMenorQueEconomica,
} from './validadores-vuelo';

type Campo =
  'idOrigen' | 'idDestino' | 'fecha' | 'hora' | 'costoEconomica' | 'costoPrimera' | 'imagen';

const CAMPOS_DE_SALIDA: Campo[] = ['idOrigen', 'idDestino', 'fecha', 'hora'];
const HORA = /^\d{2}:\d{2}$/;

function mismoValor(a: unknown, b: unknown): boolean {
  return a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;
}

/** Emite cuando el valor del control cambia de verdad (no cuando solo se revalida). */
function cambioReal<T>(control: FormControl<T>): Observable<T> {
  return control.valueChanges.pipe(
    startWith(control.value),
    distinctUntilChanged<T>(mismoValor),
    skip(1),
  );
}

/** Fecha y hora con zona para el resumen: «23:45 · Medellín, UTC-5». */
export function textoHora(h: HoraVuelo, conFecha: boolean): string {
  const base = `${h.hora} · ${h.ciudad}, ${h.zona}`;
  return conFecha ? `${h.fecha} · ${base}` : base;
}

/**
 * Programar vuelo (HU-9, CU-10): formulario con «Datos calculados» que llegan de la API mientras
 * se llena, errores por campo y un resumen, el choque con otro vuelo y la pantalla de resultado.
 * El backend valida siempre; aquí se valida solo para dar respuesta inmediata.
 */
@Component({
  selector: 'app-programar-vuelo',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatDatepicker,
    MatDatepickerInput,
    MatDatepickerToggle,
    AbrirCalendario,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatOption,
    MatPrefix,
    MatSuffix,
    MatProgressBar,
    MatProgressSpinner,
    MatSelect,
    Aviso,
    ImagenVuelo,
    InsigniaTipoVuelo,
    SelectorImagenVuelo,
  ],
  providers: [
    { provide: MAT_DATE_LOCALE, useValue: 'es-CO' },
    { provide: DateAdapter, useClass: AdaptadorFecha },
    { provide: MAT_DATE_FORMATS, useValue: FORMATOS_FECHA },
  ],
  templateUrl: './programar-vuelo.html',
  styleUrl: './programar-vuelo.scss',
})
export class ProgramarVuelo {
  private readonly api = inject(VuelosApiService);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');
  private readonly selectorImagen = viewChild(SelectorImagenVuelo);

  protected readonly rutaLista = RUTA_VUELOS_ADMIN;
  /** Primer y último día elegibles: hoy en Colombia y 365 días más (U13). */
  protected readonly rango = rangoFechasVuelo();

  /** Errores que devuelve el cálculo previo (ruta, hora inexistente) y los del envío. */
  private readonly delCalculo = new ErroresServidor();
  private readonly delEnvio = new ErroresServidor();

  protected readonly formulario = new FormGroup({
    tipo: new FormControl<TipoVuelo>('NACIONAL', { nonNullable: true }),
    idOrigen: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        this.delCalculo.validador('idOrigen'),
        this.delEnvio.validador('idOrigen'),
      ],
    }),
    idDestino: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        this.delCalculo.validador('idDestino'),
        this.delEnvio.validador('idDestino'),
      ],
    }),
    fecha: new FormControl<Date | null>(null, {
      validators: [
        Validators.required,
        this.delCalculo.validador('fecha'),
        this.delEnvio.validador('fecha'),
      ],
    }),
    hora: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        this.delCalculo.validador('hora'),
        this.delEnvio.validador('hora'),
      ],
    }),
    costoEconomica: new FormControl('', {
      nonNullable: true,
      validators: [costoValido, this.delEnvio.validador('costoEconomica')],
    }),
    costoPrimera: new FormControl('', {
      nonNullable: true,
      validators: [
        costoValido,
        primeraNoMenorQueEconomica,
        this.delEnvio.validador('costoPrimera'),
      ],
    }),
    imagen: new FormControl<File | null>(null, {
      validators: [this.delEnvio.validador('imagen')],
    }),
  });

  protected readonly ciudades = signal<Ciudad[]>([]);
  protected readonly errorCiudades = signal<string | null>(null);
  protected readonly cargandoCiudades = signal(true);

  protected readonly calculo = signal<CalculoVuelo | null>(null);
  protected readonly zonaOrigen = signal<string | null>(null);
  protected readonly calculando = signal(false);
  protected readonly errorCalculo = signal<string | null>(null);
  protected readonly rutaInvalida = signal(false);

  protected readonly enviando = signal(false);
  protected readonly intentado = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly conflicto = signal<string | null>(null);
  protected readonly resultado = signal<VueloProgramado | null>(null);

  /** Cambia con cada evento del formulario para recalcular lo que depende de sus errores. */
  private readonly version = signal(0);

  private readonly valorOrigen = signal('');
  private readonly valorDestino = signal('');
  private readonly imagenGenerica = signal<string | null>(null);
  private readonly valorTipo = signal<TipoVuelo>('NACIONAL');

  /** Listas filtradas por el tipo elegido (V13); el backend vuelve a validar la ruta. */
  protected readonly opcionesOrigen = computed(() =>
    ciudadesDeOrigen(this.ciudades(), this.valorTipo()),
  );
  protected readonly opcionesDestino = computed(() =>
    ciudadesDeDestino(this.ciudades(), this.valorTipo(), this.valorOrigen() || null),
  );
  protected readonly ayudaRuta = computed(() =>
    this.valorTipo() === 'NACIONAL'
      ? 'Vuelo nacional: dos capitales colombianas distintas.'
      : 'Vuelo internacional: una ciudad habilitada de Colombia y una del exterior, en cualquier sentido.',
  );
  /** Vista previa de la imagen: la del destino elegido o, sin destino, la genérica (E4). */
  protected readonly imagenPredeterminada = computed(
    () =>
      this.ciudades().find((c) => c.id === this.valorDestino())?.imagenUrl ?? this.imagenGenerica(),
  );
  protected readonly notaImagen = computed(() =>
    this.valorDestino() === '' ? 'Elige el destino para ver su imagen predeterminada' : null,
  );
  protected readonly nombreOrigen = computed(
    () => this.ciudades().find((c) => c.id === this.valorOrigen())?.nombre ?? null,
  );

  protected readonly camposConError = computed(() => {
    this.version();
    return Object.values(this.formulario.controls).filter((c) => c.invalid).length;
  });

  protected readonly resumenError = computed(() => {
    const n = this.camposConError();
    if (!this.intentado() || n === 0 || this.conflicto() !== null) {
      return null;
    }
    return n === 1 ? 'Revisa el campo marcado' : `Revisa los ${n} campos marcados`;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    void this.cargarCiudades();
    this.api
      .imagenGenerica()
      .then((url) => this.imagenGenerica.set(url))
      .catch(() => undefined);

    this.formulario.events.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      this.version.update((n) => n + 1);
      this.valorOrigen.set(this.formulario.controls.idOrigen.value);
      this.valorDestino.set(this.formulario.controls.idDestino.value);
      this.valorTipo.set(this.formulario.controls.tipo.value);
    });

    const { tipo, idOrigen, idDestino, fecha, hora, costoEconomica, costoPrimera } =
      this.formulario.controls;

    // Al cambiar el tipo se vacían la ruta y la tarjeta; al cambiar el origen de lado
    // (internacional), el destino deja de valer.
    cambioReal(tipo)
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe(() => {
        idOrigen.setValue('');
        idDestino.setValue('');
        this.dejarSinTocar(idOrigen);
        this.dejarSinTocar(idDestino);
        this.calculo.set(null);
        this.zonaOrigen.set(null);
        this.rutaInvalida.set(false);
      });
    cambioReal(idOrigen)
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe((origen) => {
        if (
          idDestino.value !== '' &&
          !destinoSigueValido(this.ciudades(), tipo.value, origen || null, idDestino.value)
        ) {
          idDestino.setValue('');
          this.dejarSinTocar(idDestino);
        }
      });

    // Solo cuentan los cambios de valor reales: poner o quitar un error del servidor también
    // dispara `valueChanges`, con el mismo valor.
    const cambioDeSalida$ = merge(
      cambioReal(idOrigen),
      cambioReal(idDestino),
      cambioReal(fecha),
      cambioReal(hora),
    );

    // Un error del envío sobre ruta o salida deja de valer cuando cambia cualquiera de los cuatro.
    cambioDeSalida$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      this.conflicto.set(null);
      for (const campo of CAMPOS_DE_SALIDA) {
        this.delEnvio.limpiar(campo, this.formulario.controls[campo]);
      }
    });

    costoEconomica.valueChanges
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe(() => costoPrimera.updateValueAndValidity({ emitEvent: false }));

    // «Datos calculados»: se pide a la API al cambiar origen, destino, fecha u hora.
    cambioDeSalida$
      .pipe(
        debounceTime(300),
        map(() => this.datosDeCalculo()),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        switchMap((datos) => {
          if (datos === null) {
            return of({ vacio: true as const });
          }
          this.calculando.set(true);
          return from(this.api.calcular(datos)).pipe(
            map((respuesta) => ({ respuesta })),
            catchError((err: unknown) => of({ err })),
          );
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((salida) => {
        this.calculando.set(false);
        this.limpiarErroresDeCalculo();
        this.errorCalculo.set(null);
        this.rutaInvalida.set(false);
        if ('vacio' in salida) {
          this.calculo.set(null);
          this.zonaOrigen.set(null);
        } else if ('respuesta' in salida) {
          this.calculo.set(salida.respuesta);
          this.zonaOrigen.set(salida.respuesta.zonaOrigen);
        } else {
          this.calculo.set(null);
          this.alFallarCalculo(salida.err);
        }
      });
  }

  /** Un campo vaciado por la propia pantalla no debe quedar en rojo con «obligatorio». */
  private dejarSinTocar(control: FormControl<string>): void {
    control.markAsPristine();
    control.markAsUntouched();
    this.intentado.set(false);
  }

  private async cargarCiudades(): Promise<void> {
    this.cargandoCiudades.set(true);
    this.errorCiudades.set(null);
    try {
      this.ciudades.set(await this.api.ciudades());
    } catch (err) {
      this.errorCiudades.set(mensajeDeError(err));
    } finally {
      this.cargandoCiudades.set(false);
    }
  }

  protected reintentarCiudades(): void {
    void this.cargarCiudades();
  }

  private datosDeCalculo(): DatosCalculo | null {
    const { tipo, idOrigen, idDestino, fecha, hora } = this.formulario.controls;
    if (idOrigen.value === '') {
      return null;
    }
    const datos: DatosCalculo = { tipo: tipo.value, idOrigen: idOrigen.value };
    if (idDestino.value !== '') {
      datos.idDestino = idDestino.value;
    }
    const dia = fecha.value;
    if (dia instanceof Date && !Number.isNaN(dia.getTime())) {
      datos.fecha = fechaAIso(dia);
    }
    if (HORA.test(hora.value)) {
      datos.hora = hora.value;
    }
    return datos;
  }

  private limpiarErroresDeCalculo(): void {
    for (const campo of CAMPOS_DE_SALIDA) {
      this.delCalculo.limpiar(campo, this.formulario.controls[campo]);
    }
  }

  private alFallarCalculo(err: unknown): void {
    const errores = erroresDeCampo(err);
    let alguno = false;
    for (const { campo, mensaje } of errores) {
      if (CAMPOS_DE_SALIDA.includes(campo as Campo)) {
        alguno = true;
        const control = this.formulario.controls[campo as 'idOrigen'];
        this.delCalculo.poner(campo, control, mensaje);
      }
    }
    if (errores.some((e) => e.campo === 'idDestino')) {
      this.rutaInvalida.set(true);
    }
    if (!alguno) {
      this.errorCalculo.set(mensajeDeError(err));
    }
  }

  /** Mensaje de error de un campo (null si no tiene). */
  protected mensaje(campo: Campo): string | null {
    this.version();
    const errores = this.formulario.controls[campo].errors;
    if (campo === 'fecha' && (errores?.['matDatepickerMin'] || errores?.['matDatepickerMax'])) {
      return mensajeFueraDeRango(this.rango.max);
    }
    return mensajeDeErrores(errores);
  }

  protected formatearCosto(control: FormControl<string>, evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    control.setValue(conMiles(digitosDeCosto(entrada.value).slice(0, 9)));
  }

  protected readonly tarjeta = computed(() => {
    const c = this.calculo();
    return {
      tipo: c?.tipo ?? null,
      duracion: c?.duracionMinutos ? formatoDuracion(c.duracionMinutos) : null,
      salida: c?.salida ? textoHora(c.salida, false) : null,
      llegada: c?.llegada ? textoHora(c.llegada, true) : null,
    };
  });

  protected readonly ayudaTarjeta = computed(() => {
    const t = this.tarjeta();
    if (this.rutaInvalida()) {
      return 'Elige una ruta válida para calcular el tipo, la duración y la llegada.';
    }
    if (t.tipo !== null && t.salida !== null) {
      return 'Se calculan con la ruta y la salida. No se escriben.';
    }
    return 'Elige origen, destino y salida para ver el tipo, la duración y la llegada.';
  });

  protected pesos(valor: number): string {
    return formatoPesos(valor);
  }

  protected duracion(minutos: number): string {
    return formatoDuracion(minutos);
  }

  protected horaTexto(h: HoraVuelo, conFecha: boolean): string {
    return textoHora(h, conFecha);
  }

  protected tipoTexto(tipo: string): string {
    return tipo === 'NACIONAL' ? 'Nacional' : 'Internacional';
  }

  protected async programar(): Promise<void> {
    this.error.set(null);
    this.conflicto.set(null);
    for (const campo of Object.keys(this.formulario.controls) as Campo[]) {
      this.delEnvio.limpiar(campo, this.formulario.controls[campo]);
    }
    this.intentado.set(true);
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      this.enfocarError();
      return;
    }

    const v = this.formulario.getRawValue();
    const fecha = v.fecha;
    if (!(fecha instanceof Date)) {
      return;
    }
    this.enviando.set(true);
    try {
      const creado = await this.api.programar({
        tipo: v.tipo,
        idOrigen: v.idOrigen,
        idDestino: v.idDestino,
        fecha: fechaAIso(fecha),
        hora: v.hora,
        costoEconomica: digitosDeCosto(v.costoEconomica),
        costoPrimera: digitosDeCosto(v.costoPrimera),
        imagen: v.imagen,
      });
      this.resultado.set(creado);
      this.enfocarTitulo();
    } catch (err) {
      this.alFallarEnvio(err);
    } finally {
      this.enviando.set(false);
    }
  }

  private alFallarEnvio(err: unknown): void {
    const estado = err instanceof HttpErrorResponse ? err.status : 0;
    const { imagen, hora } = this.formulario.controls;

    if (estado === 413) {
      this.delEnvio.poner('imagen', imagen, mensajeDeError(err));
      this.enfocarError();
      return;
    }
    if (estado === 409) {
      this.conflicto.set(mensajeDeError(err));
      this.delEnvio.poner('hora', hora, 'Cambia la hora de salida.');
      this.enfocarError();
      return;
    }
    if (estado === 400 && codigoDeError(err) !== null) {
      let sinCampo = erroresDeCampo(err).length === 0;
      // Un mismo mensaje en fecha y hora (anticipación) se dice una vez; el otro campo solo se marca.
      const dichos = new Set<string>();
      for (const { campo, mensaje } of erroresDeCampo(err)) {
        if (campo in this.formulario.controls && campo !== 'tipo') {
          const repetido = CAMPOS_DE_SALIDA.includes(campo as Campo) && dichos.has(mensaje);
          dichos.add(mensaje);
          this.delEnvio.poner(
            campo,
            this.formulario.controls[campo as Campo],
            repetido ? '' : mensaje,
          );
        } else {
          sinCampo = true;
        }
      }
      if (sinCampo) {
        this.error.set(mensajeDeError(err));
      }
      this.enfocarError();
      return;
    }
    this.error.set(mensajeDeError(err));
  }

  protected programarOtro(): void {
    this.resultado.set(null);
    this.intentado.set(false);
    this.calculo.set(null);
    this.zonaOrigen.set(null);
    this.rutaInvalida.set(false);
    this.formulario.reset({
      tipo: 'NACIONAL',
      idOrigen: '',
      idDestino: '',
      fecha: null,
      hora: '',
      costoEconomica: '',
      costoPrimera: '',
      imagen: null,
    });
    this.enfocarTitulo();
  }

  /** Foco al primer campo inválido; si es la imagen (su input está oculto), al botón del selector. */
  private enfocarError(): void {
    afterNextRender(
      () => {
        const raiz = this.anfitrion.nativeElement;
        const campo = raiz.querySelector('input.ng-invalid, mat-select.ng-invalid');
        if (campo === null && this.formulario.controls.imagen.invalid) {
          this.selectorImagen()?.enfocar();
        } else {
          enfocarPrimerInvalido(raiz);
        }
      },
      { injector: this.injector },
    );
  }

  private enfocarTitulo(): void {
    afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
  }
}
