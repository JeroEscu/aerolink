import { Component, input, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatError, MatFormField, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { mensajeDeErrores } from '../../core/formularios/validadores';

/** Campo de contraseña con botón para mostrarla u ocultarla (nombre accesible y `aria-pressed`). */
@Component({
  selector: 'app-campo-contrasena',
  imports: [
    ReactiveFormsModule,
    MatFormField,
    MatInput,
    MatError,
    MatIcon,
    MatIconButton,
    MatSuffix,
  ],
  templateUrl: './campo-contrasena.html',
  styleUrl: './campo-contrasena.scss',
})
export class CampoContrasena {
  readonly control = input.required<FormControl<string>>();
  readonly idCampo = input.required<string>();
  readonly etiqueta = input('Contraseña');
  readonly placeholder = input('');
  readonly autocompletado = input<'current-password' | 'new-password'>('current-password');
  /** Id de un elemento que describe el campo (p. ej. las reglas de la contraseña). */
  readonly descritoPor = input<string | null>(null);
  /** Si es false, el campo no muestra su error (lo muestra la pantalla de otra forma). */
  readonly mostrarError = input(true);

  protected readonly visible = signal(false);

  protected alternar(): void {
    this.visible.update((v) => !v);
  }

  protected mensaje(): string | null {
    return mensajeDeErrores(this.control().errors);
  }
}
