import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  ReactiveFormsModule,
  ValidationErrors,
} from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatFormField, MatSuffix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Aviso } from '../../../compartido/aviso/aviso';
import { InsigniaVuelo } from '../../../compartido/insignia-vuelo/insignia-vuelo';
import { PrecioPromocion } from '../../../compartido/precio-promocion/precio-promocion';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import { PromocionCreada, PromocionesVuelo } from '../../../core/modelos/promocion';
import { precioConPromocion } from '../../../core/vuelos/precio';
import { PromocionesApiService } from '../../../core/vuelos/promociones-api.service';

export const MENSAJE_PORCENTAJE = 'El porcentaje debe ser un número entero entre 1 y 90.';
export const MENSAJE_NO_PROGRAMADO =
  'No se puede crear la promoción. El vuelo ya no está PROGRAMADO o su salida ya pasó.';

export interface DatosDialogoCrearPromocion {
  codigo: number;
}

/** Entero de 1 a 90 escrito solo con dígitos; «12,5», «0», «91» o texto no valen. */
export function porcentajeValido(texto: string): number | null {
  const limpio = texto.trim();
  if (!/^[0-9]+$/.test(limpio)) {
    return null;
  }
  const valor = Number(limpio);
  return valor >= 1 && valor <= 90 ? valor : null;
}

function validarPorcentaje(control: AbstractControl<string>): ValidationErrors | null {
  return porcentajeValido(control.value) === null ? { porcentaje: true } : null;
}

/** El error se ve en cuanto la persona escribe, sin esperar a que salga del campo. */
const errorAlEscribir: ErrorStateMatcher = {
  isErrorState: (control) => !!control && control.invalid && control.dirty,
};

type Fase = 'cargando' | 'listo' | 'error';

/**
 * Diálogo «Crear promoción del vuelo N» (HU13-V1 a HU13-V3): carga el vuelo con sus promociones,
 * valida el porcentaje (entero de 1 a 90) y muestra la vista previa con la mayor promoción activa
 * (Pregunta 4). Se cierra con la promoción creada; quien lo abre decide a dónde ir.
 */
@Component({
  selector: 'app-dialogo-crear-promocion',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatDialogActions,
    MatDialogContent,
    MatDialogTitle,
    MatFormField,
    MatIcon,
    MatInput,
    MatProgressBar,
    MatProgressSpinner,
    MatSuffix,
    Aviso,
    InsigniaVuelo,
    PrecioPromocion,
  ],
  providers: [{ provide: ErrorStateMatcher, useValue: errorAlEscribir }],
  templateUrl: './dialogo-crear-promocion.html',
  styleUrl: './dialogo-crear-promocion.scss',
})
export class DialogoCrearPromocion {
  protected readonly codigo = inject<DatosDialogoCrearPromocion>(MAT_DIALOG_DATA).codigo;
  private readonly ref = inject<MatDialogRef<DialogoCrearPromocion, PromocionCreada>>(MatDialogRef);
  private readonly api = inject(PromocionesApiService);
  private readonly injector = inject(Injector);
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');

  protected readonly mensajePorcentaje = MENSAJE_PORCENTAJE;
  protected readonly control = new FormControl('', {
    nonNullable: true,
    validators: [validarPorcentaje],
  });
  private readonly texto = toSignal(this.control.valueChanges, { initialValue: '' });

  protected readonly fase = signal<Fase>('cargando');
  protected readonly vuelo = signal<PromocionesVuelo | null>(null);
  protected readonly errorCarga = signal<string | null>(null);
  /** El vuelo ya no se puede promocionar (al abrir o por un 409 al crear). */
  protected readonly bloqueo = signal<string | null>(null);
  protected readonly errorCrear = signal<string | null>(null);
  protected readonly enviando = signal(false);

  /** Porcentaje escrito si es válido. */
  protected readonly porcentaje = computed(() => porcentajeValido(this.texto()));
  /** Mayor promoción activa vigente: la que ven hoy los clientes. */
  protected readonly mayorActiva = computed(() => this.vuelo()?.precio?.porcentaje ?? null);
  /** Porcentaje que de verdad verán los clientes con la promoción nueva. */
  protected readonly aplicado = computed(() => {
    const p = this.porcentaje();
    return p === null ? null : Math.max(p, this.mayorActiva() ?? 0);
  });
  protected readonly sinEfecto = computed(() => {
    const p = this.porcentaje();
    const mayor = this.mayorActiva();
    return p !== null && mayor !== null && mayor >= p;
  });
  protected readonly clases = computed(() => {
    const v = this.vuelo();
    const aplicado = this.aplicado();
    if (v === null || aplicado === null) {
      return [];
    }
    return [
      {
        nombre: 'Económica',
        costo: v.costoEconomica,
        precio: precioConPromocion(v.costoEconomica, aplicado),
      },
      {
        nombre: 'Primera clase',
        costo: v.costoPrimera,
        precio: precioConPromocion(v.costoPrimera, aplicado),
      },
    ];
  });
  /** El error se ve en cuanto la persona escribe (o intenta crear) con un valor que no vale. */
  private readonly escribio = signal(false);
  protected readonly conError = computed(
    () => this.escribio() && this.porcentaje() === null && this.bloqueo() === null,
  );
  protected readonly puedeCrear = computed(
    () =>
      this.fase() === 'listo' &&
      this.porcentaje() !== null &&
      this.bloqueo() === null &&
      !this.enviando(),
  );

  constructor() {
    this.control.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.escribio.set(true));
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.fase.set('cargando');
    this.errorCarga.set(null);
    try {
      const vuelo = await this.api.obtener(this.codigo);
      this.vuelo.set(vuelo);
      if (vuelo.estado !== 'PROGRAMADO') {
        this.bloquear(MENSAJE_NO_PROGRAMADO);
      }
      this.fase.set('listo');
      afterNextRender(() => this.campo()?.nativeElement.focus(), { injector: this.injector });
    } catch (err) {
      this.errorCarga.set(mensajeDeError(err));
      this.fase.set('error');
    }
  }

  private bloquear(mensaje: string): void {
    this.bloqueo.set(mensaje);
    this.control.disable();
  }

  /** «Cancelar» y «Cerrar»: se cierra sin resultado, así quien lo abre no hace nada. */
  protected cerrar(): void {
    this.ref.close();
  }

  protected async crear(): Promise<void> {
    const porcentaje = this.porcentaje();
    if (porcentaje === null || !this.puedeCrear()) {
      this.control.markAsDirty();
      this.escribio.set(true);
      return;
    }
    this.errorCrear.set(null);
    this.enviando.set(true);
    try {
      this.ref.close(await this.api.crear(this.codigo, porcentaje));
    } catch (err) {
      if (codigoDeError(err) === 'VUELO_NO_EDITABLE') {
        this.bloquear(mensajeDeError(err));
      } else {
        this.errorCrear.set(erroresDeCampo(err)[0]?.mensaje ?? mensajeDeError(err));
      }
    } finally {
      this.enviando.set(false);
    }
  }

  /** «No se puede crear la promoción. El vuelo…»: la primera frase va en negrita. */
  protected partir(mensaje: string): { inicio: string; resto: string } {
    const i = mensaje.indexOf('. ');
    return i < 0
      ? { inicio: '', resto: mensaje }
      : { inicio: mensaje.slice(0, i + 1), resto: mensaje.slice(i + 1) };
  }
}
