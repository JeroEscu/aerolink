import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatOption, MatSelect } from '@angular/material/select';
import { map, startWith } from 'rxjs';
import { Aviso } from '../../../compartido/aviso/aviso';
import { codigoDeError, mensajeDeError } from '../../../core/errores/error-api';
import { ResultadoFuerzaMayor } from '../../../core/modelos/fuerza-mayor';
import { VentasVuelo, VueloDialogo } from '../../../core/modelos/vuelo';
import { FuerzaMayorApiService } from '../../../core/vuelos/fuerza-mayor-api.service';
import {
  LISTA_MOTIVOS,
  MotivoFuerzaMayor,
  OTRO_MOTIVO_MAXIMO,
  OTRO_MOTIVO_MINIMO,
} from '../../../core/vuelos/motivos-fuerza-mayor';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';

export interface DatosDialogoFuerzaMayor {
  fila: VueloDialogo;
}

/** Resultado: el vuelo cancelado, o `recargar` si la lista quedó desactualizada. */
export type ResultadoDialogoFuerzaMayor = ResultadoFuerzaMayor | 'recargar';

export const MENSAJE_ELIGE_MOTIVO = 'Elige un motivo de la lista.';
export const MENSAJE_OTRO_MOTIVO = `Escribe el motivo, de ${OTRO_MOTIVO_MINIMO} a ${OTRO_MOTIVO_MAXIMO} caracteres.`;

/** Largo del texto sin los espacios de los extremos (como lo cuenta el backend). */
const largoRecortado = (valor: string): number => valor.trim().length;

function validarOtroMotivo(control: AbstractControl<string>): ValidationErrors | null {
  const largo = largoRecortado(control.value ?? '');
  return largo >= OTRO_MOTIVO_MINIMO && largo <= OTRO_MOTIVO_MAXIMO ? null : { largo: true };
}

/**
 * Diálogo «Cancelar por fuerza mayor» (HU11-V2, HU-12): un solo paso. Muestra los conteos de
 * `GET :codigo/ventas`, pide el motivo de E5 (con «Otro», un texto de 10 a 300 caracteres) y
 * confirma. Cada comprador elegirá luego la solución de su reserva; aquí no se decide ninguna.
 */
@Component({
  selector: 'app-dialogo-fuerza-mayor',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatDialogActions,
    MatDialogContent,
    MatDialogTitle,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatLabel,
    MatOption,
    MatProgressBar,
    MatProgressSpinner,
    MatSelect,
    Aviso,
  ],
  templateUrl: './dialogo-fuerza-mayor.html',
  styleUrl: './dialogo-fuerza-mayor.scss',
})
export class DialogoFuerzaMayor {
  protected readonly fila = inject<DatosDialogoFuerzaMayor>(MAT_DIALOG_DATA).fila;
  private readonly ref =
    inject<MatDialogRef<DialogoFuerzaMayor, ResultadoDialogoFuerzaMayor>>(MatDialogRef);
  private readonly ventasApi = inject(VuelosApiService);
  private readonly fuerzaMayor = inject(FuerzaMayorApiService);

  protected readonly motivos = LISTA_MOTIVOS;
  protected readonly maximo = OTRO_MOTIVO_MAXIMO;
  protected readonly mensajeMotivo = MENSAJE_ELIGE_MOTIVO;
  protected readonly mensajeOtro = MENSAJE_OTRO_MOTIVO;

  protected readonly formulario = new FormGroup({
    motivo: new FormControl<MotivoFuerzaMayor | ''>('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    otroMotivo: new FormControl('', { nonNullable: true }),
  });

  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly ventas = signal<VentasVuelo | null>(null);
  protected readonly enviando = signal(false);
  protected readonly errorEnvio = signal<string | null>(null);
  /** Tras un 409 la lista está desactualizada: la única salida es recargarla. */
  protected readonly debeRecargar = signal(false);
  protected readonly desactualizado = signal(false);

  private readonly motivoElegido = toSignal(
    this.formulario.controls.motivo.valueChanges.pipe(
      startWith(this.formulario.controls.motivo.value),
    ),
    { requireSync: true },
  );
  private readonly textoOtro = toSignal(
    this.formulario.controls.otroMotivo.valueChanges.pipe(
      startWith(this.formulario.controls.otroMotivo.value),
      map(largoRecortado),
    ),
    { requireSync: true },
  );

  protected readonly esOtro = computed(() => this.motivoElegido() === 'OTRO');
  protected readonly largoOtro = this.textoOtro;
  /** El formulario es válido: hay motivo y, con «Otro», un texto de 10 a 300 caracteres. */
  protected readonly completo = computed(() => {
    const motivo = this.motivoElegido();
    if (motivo === '') {
      return false;
    }
    return (
      motivo !== 'OTRO' ||
      (this.textoOtro() >= OTRO_MOTIVO_MINIMO && this.textoOtro() <= OTRO_MOTIVO_MAXIMO)
    );
  });
  protected readonly puedeConfirmar = computed(
    () => this.ventas() !== null && this.completo() && !this.enviando() && !this.debeRecargar(),
  );

  /** Plazo para elegir según el tipo: 1 h antes de la salida en nacionales, 3 h en internacionales. */
  protected readonly horasPlazo = this.fila.tipo === 'INTERNACIONAL' ? 3 : 1;

  constructor() {
    this.formulario.controls.otroMotivo.addValidators(validarOtroMotivo);
    this.formulario.controls.motivo.valueChanges.subscribe((motivo) => {
      // El texto de «Otro» solo se envía con «Otro»: al cambiar de motivo se descarta.
      if (motivo !== 'OTRO') {
        this.formulario.controls.otroMotivo.reset('');
      }
      this.formulario.controls.otroMotivo.updateValueAndValidity();
    });
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    try {
      this.ventas.set(await this.ventasApi.ventas(this.fila.codigo));
    } catch (err) {
      this.error.set(mensajeDeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  protected async confirmar(): Promise<void> {
    if (!this.puedeConfirmar()) {
      this.formulario.markAllAsTouched();
      return;
    }
    const { motivo, otroMotivo } = this.formulario.getRawValue();
    if (motivo === '') {
      return;
    }
    this.errorEnvio.set(null);
    this.enviando.set(true);
    this.ref.disableClose = true;
    this.formulario.disable({ emitEvent: false });
    try {
      const resultado = await this.fuerzaMayor.confirmar(this.fila.codigo, {
        version: this.fila.version,
        motivo,
        ...(motivo === 'OTRO' ? { otroMotivo: otroMotivo.trim() } : {}),
      });
      this.ref.close(resultado);
    } catch (err) {
      const codigo = codigoDeError(err);
      if (codigo === 'VUELO_MODIFICADO') {
        this.desactualizado.set(true);
        this.errorEnvio.set('El vuelo cambió, recarga.');
        this.debeRecargar.set(true);
      } else if (codigo === 'VUELO_NO_EDITABLE' || codigo === 'VUELO_SIN_VENTAS') {
        this.errorEnvio.set(mensajeDeError(err));
        this.debeRecargar.set(true);
      } else {
        this.errorEnvio.set(mensajeDeError(err));
      }
    } finally {
      this.enviando.set(false);
      this.ref.disableClose = false;
      this.formulario.enable({ emitEvent: false });
    }
  }

  protected recargar(): void {
    this.ref.close('recargar');
  }

  protected volver(): void {
    this.ref.close(this.debeRecargar() ? 'recargar' : undefined);
  }

  protected tiquetes(n: number): string {
    return `${n} ${n === 1 ? 'tiquete pagado' : 'tiquetes pagados'}`;
  }

  protected compras(n: number): string {
    return `${n} ${n === 1 ? 'compra afectada' : 'compras afectadas'}`;
  }

  protected reservas(n: number): string {
    return `${n} ${n === 1 ? 'reserva sin pagar' : 'reservas sin pagar'}`;
  }
}
