import { booleanAttribute, Component, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatIcon } from '@angular/material/icon';
import { MatFormField, MatError } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { mensajeDeErrores } from '../../core/formularios/validadores';

/**
 * Campo de texto con la etiqueta fija encima, ayuda opcional y el error con icono
 * asociado al campo con `aria-describedby`. El error se muestra cuando el control se tocó.
 */
@Component({
  selector: 'app-campo-texto',
  imports: [ReactiveFormsModule, MatFormField, MatInput, MatError, MatIcon],
  templateUrl: './campo-texto.html',
  styleUrl: './campo-texto.scss',
})
export class CampoTexto {
  readonly control = input.required<FormControl<string>>();
  readonly idCampo = input.required<string>();
  readonly etiqueta = input.required<string>();
  readonly tipo = input<'text' | 'email'>('text');
  readonly placeholder = input('');
  readonly autocompletado = input('off');
  readonly inputmode = input<string | null>(null);
  readonly maxlength = input<number | null>(null);
  readonly ayuda = input<string | null>(null);
  /** Id de otro elemento (p. ej. un aviso) que también describe el campo. */
  readonly descritoPor = input<string | null>(null);
  /** Para correo, usuario e identificadores: sin corrector ni mayúscula automática. */
  readonly sinCorreccion = input(false, { transform: booleanAttribute });

  protected descripcion(): string | null {
    const ids = [this.ayuda() ? `${this.idCampo()}-ayuda` : null, this.descritoPor()].filter(
      (id) => id !== null,
    );
    return ids.length > 0 ? ids.join(' ') : null;
  }

  protected mensaje(): string | null {
    return mensajeDeErrores(this.control().errors);
  }
}
