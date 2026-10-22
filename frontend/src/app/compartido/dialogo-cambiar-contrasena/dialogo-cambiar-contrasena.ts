import { HttpClient } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { erroresDeCampo, mensajeDeError } from '../../core/errores/error-api';
import { ErroresServidor } from '../../core/formularios/errores-servidor';
import { enfocarPrimerInvalido } from '../../core/formularios/foco';
import {
  coincideCon,
  contrasenaValida,
  obligatorioSinEspacios,
} from '../../core/formularios/validadores';
import { Aviso } from '../aviso/aviso';
import { CampoContrasena } from '../campo-contrasena/campo-contrasena';
import { ReglasContrasena } from '../reglas-contrasena/reglas-contrasena';

export const MENSAJE_CONTRASENA_CAMBIADA = 'Tu contraseña se actualizó.';

type Campo = 'contrasenaActual' | 'contrasenaNueva' | 'confirmacionContrasena';

/**
 * Diálogo «Cambiar contraseña» (HU-4.7). Cierra con `true` si se cambió. Un 400 (incluida la
 * contraseña actual incorrecta) deja el diálogo abierto con el error bajo su campo; no es un 401,
 * así que el interceptor no cierra la sesión.
 */
@Component({
  selector: 'app-dialogo-cambiar-contrasena',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatProgressSpinner,
    Aviso,
    CampoContrasena,
    ReglasContrasena,
  ],
  templateUrl: './dialogo-cambiar-contrasena.html',
  styleUrl: './dialogo-cambiar-contrasena.scss',
})
export class DialogoCambiarContrasena {
  private readonly http = inject(HttpClient);
  private readonly dialogo = inject<MatDialogRef<DialogoCambiarContrasena, boolean>>(MatDialogRef);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly servidor = new ErroresServidor();
  protected readonly formulario = new FormGroup({
    contrasenaActual: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, this.servidor.validador('contrasenaActual')],
    }),
    contrasenaNueva: new FormControl('', {
      nonNullable: true,
      validators: [
        obligatorioSinEspacios,
        contrasenaValida,
        this.servidor.validador('contrasenaNueva'),
      ],
    }),
    confirmacionContrasena: new FormControl('', {
      nonNullable: true,
      validators: [
        obligatorioSinEspacios,
        coincideCon('contrasenaNueva'),
        this.servidor.validador('confirmacionContrasena'),
      ],
    }),
  });

  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // La coincidencia depende de otro control: se revalida al cambiar la contraseña nueva.
    const { contrasenaNueva, confirmacionContrasena } = this.formulario.controls;
    contrasenaNueva.valueChanges
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => confirmacionContrasena.updateValueAndValidity());
  }

  protected async guardar(): Promise<void> {
    const controles = this.formulario.controls;
    (Object.keys(controles) as Campo[]).forEach((c) => this.servidor.limpiar(c, controles[c]));
    this.error.set(null);

    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      this.enfocar();
      return;
    }

    this.enviando.set(true);
    // Con la petición en vuelo no se cierra (Esc, clic fuera ni «Cancelar»): si prospera, la
    // persona debe ver el resultado.
    this.dialogo.disableClose = true;
    try {
      await firstValueFrom(
        this.http.post<{ mensaje: string }>(
          `${environment.apiUrl}/auth/cambiar-contrasena`,
          this.formulario.getRawValue(),
        ),
      );
    } catch (err) {
      this.mostrarError(err);
      return;
    } finally {
      this.enviando.set(false);
      this.dialogo.disableClose = false;
    }
    this.dialogo.close(true);
  }

  private mostrarError(err: unknown): void {
    const controles = this.formulario.controls;
    let alguno = false;
    for (const e of erroresDeCampo(err)) {
      if (e.campo in controles) {
        const campo = e.campo as Campo;
        this.servidor.poner(campo, controles[campo], e.mensaje);
        alguno = true;
      }
    }
    if (alguno) {
      this.enfocar();
    } else {
      this.error.set(mensajeDeError(err));
    }
  }

  private enfocar(): void {
    afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
      injector: this.injector,
    });
  }
}
