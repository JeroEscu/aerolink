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
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButton } from '@angular/material/button';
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
import { ActivatedRoute, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, from, map, merge, of, switchMap } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AbrirCalendario } from '../../../compartido/abrir-calendario/abrir-calendario';
import { Aviso } from '../../../compartido/aviso/aviso';
import { ImagenVuelo } from '../../../compartido/imagen-vuelo/imagen-vuelo';
import { InsigniaTipoVuelo } from '../../../compartido/insignia-tipo-vuelo/insignia-tipo-vuelo';
import { InsigniaVuelo } from '../../../compartido/insignia-vuelo/insignia-vuelo';
import { SelectorImagenVuelo } from '../../../compartido/selector-imagen-vuelo/selector-imagen-vuelo';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../../core/formularios/adaptador-fecha';
import { ErroresServidor } from '../../../core/formularios/errores-servidor';
import { enfocarPrimerInvalido } from '../../../core/formularios/foco';
import { fechaAIso, mensajeDeErrores } from '../../../core/formularios/validadores';
import {
  CalculoVuelo,
  DatosEditarVuelo,
  formatoDuracion,
  formatoPesos,
  HoraVuelo,
  VueloEdicion,
  VueloEditado,
} from '../../../core/modelos/vuelo';
import { RUTA_VUELOS_ADMIN } from '../../../core/rutas';
import { mensajeFueraDeRango, rangoFechasVuelo } from '../../../core/vuelos/horizonte';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import { textoHora } from '../programar-vuelo/programar-vuelo';
import {
  conMiles,
  costoValido,
  digitosDeCosto,
  primeraNoMenorQueEconomica,
} from '../programar-vuelo/validadores-vuelo';

type Campo = 'fecha' | 'hora' | 'costoEconomica' | 'costoPrimera' | 'puerta' | 'imagen';

const ENVIABLES_CON_ERROR: Campo[] = ['costoEconomica', 'costoPrimera', 'puerta'];

export const MENSAJE_PUERTA =
  'La puerta debe tener de 1 a 10 caracteres, solo letras y números (sin espacios ni símbolos).';

/** Recorta los extremos y pasa a mayúsculas; vacía significa «sin puerta». */
export function normalizarPuerta(texto: string): string {
  return texto.trim().toUpperCase();
}

const puertaValida = (control: AbstractControl): ValidationErrors | null => {
  const valor = normalizarPuerta(typeof control.value === 'string' ? control.value : '');
  return valor === '' || /^[A-Z0-9]{1,10}$/.test(valor)
    ? null
    : { puerta: { mensaje: MENSAJE_PUERTA } };
};

interface FilaCambio {
  campo: string;
  antes: string;
  ahora: string;
}

/**
 * Editar vuelo y puerta de embarque (HU-10, CU-11). Según `modo` del servidor: DATOS (sin ventas),
 * PUERTA (con ventas) o LECTURA (REALIZADO o CANCELADO). «Asignar puerta» abre esta misma pantalla
 * con `?foco=puerta`. El backend valida siempre; aquí solo se da respuesta inmediata.
 */
@Component({
  selector: 'app-editar-vuelo',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatDatepicker,
    MatDatepickerInput,
    MatDatepickerToggle,
    AbrirCalendario,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatPrefix,
    MatSuffix,
    MatProgressBar,
    MatProgressSpinner,
    Aviso,
    ImagenVuelo,
    InsigniaTipoVuelo,
    InsigniaVuelo,
    SelectorImagenVuelo,
  ],
  providers: [
    { provide: MAT_DATE_LOCALE, useValue: 'es-CO' },
    { provide: DateAdapter, useClass: AdaptadorFecha },
    { provide: MAT_DATE_FORMATS, useValue: FORMATOS_FECHA },
  ],
  templateUrl: './editar-vuelo.html',
  styleUrl: './editar-vuelo.scss',
})
export class EditarVuelo {
  private readonly api = inject(VuelosApiService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');
  private readonly selectorImagen = viewChild(SelectorImagenVuelo);
  private readonly bandaConflicto = viewChild<ElementRef<HTMLElement>>('bandaConflicto');

  protected readonly rutaLista = RUTA_VUELOS_ADMIN;
  /** Primer y último día elegibles: hoy en Colombia y 365 días más (U13). */
  protected readonly rango = rangoFechasVuelo();
  private readonly codigo = this.ruta.snapshot.paramMap.get('codigo') ?? '';
  private readonly pedirFocoPuerta = this.ruta.snapshot.queryParamMap.get('foco') === 'puerta';

  private readonly delCalculo = new ErroresServidor();
  private readonly delEnvio = new ErroresServidor();

  protected readonly formulario = new FormGroup({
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
    puerta: new FormControl('', {
      nonNullable: true,
      validators: [puertaValida, this.delEnvio.validador('puerta')],
    }),
    imagen: new FormControl<File | null>(null, {
      validators: [this.delEnvio.validador('imagen')],
    }),
  });

  protected readonly vuelo = signal<VueloEdicion | null>(null);
  protected readonly cargando = signal(true);
  protected readonly noEncontrado = signal(false);
  protected readonly errorCarga = signal<string | null>(null);

  protected readonly calculo = signal<CalculoVuelo | null>(null);
  protected readonly calculando = signal(false);
  protected readonly errorCalculo = signal<string | null>(null);

  protected readonly quitarImagen = signal(false);
  protected readonly enviando = signal(false);
  protected readonly intentado = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Mensaje del servidor tras recargar por un 409 (con ventas, no editable). */
  protected readonly avisoRecarga = signal<string | null>(null);
  protected readonly conflicto = signal<string | null>(null);
  protected readonly desactualizado = signal(false);
  /** El último guardado exitoso quitó la imagen (el resumen dice «ilustración por defecto»). */
  private readonly imagenQuitada = signal(false);
  protected readonly resultado = signal<VueloEditado | null>(null);

  private readonly version = signal(0);

  protected readonly modo = computed(() => this.vuelo()?.modo ?? 'LECTURA');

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

  /** Hay algo distinto de lo guardado (puerta ya normalizada). */
  protected readonly hayCambios = computed(() => {
    this.version();
    const v = this.vuelo();
    if (v === null || v.modo === 'LECTURA') {
      return false;
    }
    const f = this.formulario.getRawValue();
    const puerta = normalizarPuerta(f.puerta) !== (v.puerta ?? '');
    if (v.modo === 'PUERTA') {
      return puerta;
    }
    const dia =
      f.fecha instanceof Date && !Number.isNaN(f.fecha.getTime()) ? fechaAIso(f.fecha) : '';
    return (
      puerta ||
      dia !== v.fecha ||
      f.hora !== v.hora ||
      digitosDeCosto(f.costoEconomica) !== String(v.costoEconomica) ||
      digitosDeCosto(f.costoPrimera) !== String(v.costoPrimera) ||
      f.imagen !== null ||
      this.quitarImagen()
    );
  });

  protected readonly guardarInactivo = computed(
    () => !this.hayCambios() || this.enviando() || this.desactualizado(),
  );

  protected readonly imagenActual = computed(() => {
    const v = this.vuelo();
    return v !== null && v.tieneImagen ? { url: v.imagenUrl, nombre: 'Imagen del vuelo' } : null;
  });

  protected readonly tarjeta = computed(() => {
    const c = this.calculo();
    const v = this.vuelo();
    const duracion = c?.duracionMinutos ?? v?.duracionMinutos ?? null;
    const salida = c?.salida ?? v?.salida ?? null;
    const llegada = c?.llegada ?? v?.llegada ?? null;
    return {
      duracion: duracion !== null ? formatoDuracion(duracion) : null,
      salida: salida ? textoHora(salida, false) : null,
      llegada: llegada ? textoHora(llegada, true) : null,
    };
  });

  /** Filas del resultado: solo lo que cambió (HU10-V5). */
  protected readonly filasCambio = computed<FilaCambio[]>(() => {
    const r = this.resultado();
    if (r === null) {
      return [];
    }
    const { antes, ahora } = r;
    const filas: FilaCambio[] = [];
    if (antes.salida.instante !== ahora.salida.instante) {
      filas.push({
        campo: 'Salida',
        antes: textoHora(antes.salida, true),
        ahora: textoHora(ahora.salida, true),
      });
    }
    if (antes.llegada.instante !== ahora.llegada.instante) {
      filas.push({
        campo: 'Llegada',
        antes: textoHora(antes.llegada, true),
        ahora: textoHora(ahora.llegada, true),
      });
    }
    if (antes.costoEconomica !== ahora.costoEconomica) {
      filas.push({
        campo: 'Económica',
        antes: formatoPesos(antes.costoEconomica),
        ahora: formatoPesos(ahora.costoEconomica),
      });
    }
    if (antes.costoPrimera !== ahora.costoPrimera) {
      filas.push({
        campo: 'Primera clase',
        antes: formatoPesos(antes.costoPrimera),
        ahora: formatoPesos(ahora.costoPrimera),
      });
    }
    if (antes.puerta !== ahora.puerta) {
      filas.push({
        campo: 'Puerta',
        antes: antes.puerta ?? 'Por asignar',
        ahora: ahora.puerta ?? 'Por asignar',
      });
    }
    if (antes.imagenUrl !== ahora.imagenUrl) {
      filas.push({
        campo: 'Imagen',
        antes: 'Imagen anterior',
        ahora: this.imagenQuitada() ? 'Ilustración por defecto' : 'Imagen nueva',
      });
    }
    return filas;
  });

  protected readonly salidaCambio = computed(() =>
    this.filasCambio().some((f) => f.campo === 'Salida'),
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    void this.cargar();

    this.formulario.events.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      this.version.update((n) => n + 1);
    });

    const { fecha, hora, costoEconomica, costoPrimera } = this.formulario.controls;
    costoEconomica.valueChanges
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe(() => costoPrimera.updateValueAndValidity({ emitEvent: false }));

    const cambioDeSalida$ = merge(fecha.valueChanges, hora.valueChanges).pipe(
      map(() => this.datosDeCalculo()),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
    );

    // Un error del envío sobre la salida deja de valer cuando cambia fecha u hora.
    cambioDeSalida$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      this.conflicto.set(null);
      this.delEnvio.limpiar('fecha', fecha);
      this.delEnvio.limpiar('hora', hora);
    });

    // «Datos calculados»: se pide a la API al cambiar la fecha o la hora.
    cambioDeSalida$
      .pipe(
        debounceTime(300),
        switchMap((datos) => {
          const v = this.vuelo();
          if (
            datos === null ||
            v === null ||
            v.modo !== 'DATOS' ||
            (datos.fecha === v.fecha && datos.hora === v.hora)
          ) {
            return of({ vacio: true as const });
          }
          this.calculando.set(true);
          return from(
            this.api.calcular({
              tipo: v.tipo,
              idOrigen: v.idOrigen,
              idDestino: v.idDestino,
              fecha: datos.fecha,
              hora: datos.hora,
            }),
          ).pipe(
            map((respuesta) => ({ respuesta })),
            catchError((err: unknown) => of({ err })),
          );
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((salida) => {
        this.calculando.set(false);
        this.delCalculo.limpiar('fecha', fecha);
        this.delCalculo.limpiar('hora', hora);
        this.errorCalculo.set(null);
        if ('vacio' in salida) {
          this.calculo.set(null);
        } else if ('respuesta' in salida) {
          this.calculo.set(salida.respuesta);
        } else {
          this.calculo.set(null);
          this.alFallarCalculo(salida.err);
        }
      });
  }

  private datosDeCalculo(): { fecha: string; hora: string } | null {
    const { fecha, hora } = this.formulario.controls;
    const dia = fecha.value;
    if (
      !(dia instanceof Date) ||
      Number.isNaN(dia.getTime()) ||
      !/^\d{2}:\d{2}$/.test(hora.value)
    ) {
      return null;
    }
    return { fecha: fechaAIso(dia), hora: hora.value };
  }

  private alFallarCalculo(err: unknown): void {
    let alguno = false;
    for (const { campo, mensaje } of erroresDeCampo(err)) {
      if (campo === 'fecha' || campo === 'hora') {
        alguno = true;
        this.delCalculo.poner(campo, this.formulario.controls[campo], mensaje);
      }
    }
    if (!alguno) {
      this.errorCalculo.set(mensajeDeError(err));
    }
  }

  /** Carga el vuelo (o lo recarga) y deja el formulario con lo guardado. */
  protected async cargar(aviso: string | null = null): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);
    this.noEncontrado.set(false);
    try {
      const vuelo = await this.api.obtenerParaEditar(this.codigo);
      this.aplicar(vuelo);
      this.avisoRecarga.set(aviso);
      if (aviso === null && this.pedirFocoPuerta && vuelo.modo !== 'LECTURA') {
        this.enfocarPuerta();
      }
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) {
        this.noEncontrado.set(true);
      } else {
        this.errorCarga.set(mensajeDeError(err));
      }
    } finally {
      this.cargando.set(false);
    }
  }

  private aplicar(vuelo: VueloEdicion): void {
    this.vuelo.set(vuelo);
    this.calculo.set(null);
    this.errorCalculo.set(null);
    this.quitarImagen.set(false);
    this.error.set(null);
    this.conflicto.set(null);
    this.desactualizado.set(false);
    this.intentado.set(false);
    this.avisoRecarga.set(null);
    for (const campo of Object.keys(this.formulario.controls) as Campo[]) {
      this.delEnvio.limpiar(campo, this.formulario.controls[campo]);
    }
    const [a, m, d] = vuelo.fecha.split('-').map(Number);
    this.formulario.reset({
      fecha: new Date(a, m - 1, d),
      hora: vuelo.hora,
      costoEconomica: conMiles(String(vuelo.costoEconomica)),
      costoPrimera: conMiles(String(vuelo.costoPrimera)),
      puerta: vuelo.puerta ?? '',
      imagen: null,
    });
  }

  protected recargar(): void {
    void this.cargar().then(() => this.enfocarTitulo());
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

  protected puertaEnMayusculas(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    this.formulario.controls.puerta.setValue(entrada.value.toUpperCase());
  }

  protected alQuitarImagen(quitada: boolean): void {
    this.quitarImagen.set(quitada);
    this.version.update((n) => n + 1);
  }

  protected pesos(valor: number): string {
    return formatoPesos(valor);
  }

  protected horaTexto(h: HoraVuelo, conFecha: boolean): string {
    return textoHora(h, conFecha);
  }

  protected duracion(minutos: number): string {
    return formatoDuracion(minutos);
  }

  protected tipoTexto(tipo: string): string {
    return tipo === 'NACIONAL' ? 'Nacional' : 'Internacional';
  }

  protected async guardar(): Promise<void> {
    const v = this.vuelo();
    if (v === null || this.guardarInactivo()) {
      return;
    }
    this.error.set(null);
    this.conflicto.set(null);
    this.avisoRecarga.set(null);
    for (const campo of Object.keys(this.formulario.controls) as Campo[]) {
      this.delEnvio.limpiar(campo, this.formulario.controls[campo]);
    }
    this.intentado.set(true);
    this.formulario.markAllAsTouched();
    const f = this.formulario.getRawValue();
    if (this.formulario.invalid) {
      // Se envía igual solo si todos los errores pendientes son de campos que el servidor también
      // valida y devuelve (costos y puerta): así la pantalla muestra a la vez los que el navegador
      // no valida (anticipación de la salida), HU10-V6. Con cualquier otro error (imagen
      // rechazada, fecha u hora sin escribir) no se envía: se guardaría el resto sin aviso.
      const pendientes = (Object.keys(this.formulario.controls) as Campo[]).filter(
        (campo) => this.formulario.controls[campo].invalid,
      );
      const soloCostosYPuerta = pendientes.every((c) => ENVIABLES_CON_ERROR.includes(c));
      if (v.modo !== 'DATOS' || !soloCostosYPuerta || !(f.fecha instanceof Date) || f.hora === '') {
        this.enfocarError();
        return;
      }
    }

    const datos: DatosEditarVuelo = { version: v.version, puerta: normalizarPuerta(f.puerta) };
    if (v.modo === 'DATOS' && f.fecha instanceof Date) {
      datos.fecha = fechaAIso(f.fecha);
      datos.hora = f.hora;
      datos.costoEconomica = digitosDeCosto(f.costoEconomica);
      datos.costoPrimera = digitosDeCosto(f.costoPrimera);
      if (f.imagen !== null) {
        datos.imagen = f.imagen;
      } else if (this.quitarImagen()) {
        datos.quitarImagen = true;
      }
    }
    this.enviando.set(true);
    try {
      const respuesta = await this.api.editar(this.codigo, datos);
      this.imagenQuitada.set(datos.quitarImagen === true);
      this.resultado.set(respuesta);
      this.enfocarTitulo();
    } catch (err) {
      await this.alFallarEnvio(err);
    } finally {
      this.enviando.set(false);
    }
  }

  private async alFallarEnvio(err: unknown): Promise<void> {
    const estado = err instanceof HttpErrorResponse ? err.status : 0;
    const codigo = codigoDeError(err);
    const { imagen, hora } = this.formulario.controls;

    if (estado === 409 && codigo === 'VUELO_MODIFICADO') {
      this.desactualizado.set(true);
      // La banda puede quedar fuera de la vista: el foco la trae y la anuncia.
      afterNextRender(() => this.bandaConflicto()?.nativeElement.focus(), {
        injector: this.injector,
      });
      return;
    }
    if (estado === 409 && (codigo === 'VUELO_CON_VENTAS' || codigo === 'VUELO_NO_EDITABLE')) {
      await this.cargar(mensajeDeError(err));
      this.enfocarTitulo();
      return;
    }
    if (estado === 404) {
      this.noEncontrado.set(true);
      return;
    }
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
    if (estado === 400 && codigo !== null) {
      let sinCampo = erroresDeCampo(err).length === 0;
      const dichos = new Set<string>();
      for (const { campo, mensaje } of erroresDeCampo(err)) {
        if (campo in this.formulario.controls) {
          const repetido = (campo === 'fecha' || campo === 'hora') && dichos.has(mensaje);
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

  protected seguirEditando(): void {
    this.resultado.set(null);
    void this.cargar().then(() => this.enfocarTitulo());
  }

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

  private enfocarPuerta(): void {
    afterNextRender(
      () => this.anfitrion.nativeElement.querySelector<HTMLElement>('#puerta')?.focus(),
      { injector: this.injector },
    );
  }

  private enfocarTitulo(): void {
    afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
  }
}
