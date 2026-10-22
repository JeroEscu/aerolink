import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatError, MatFormField } from '@angular/material/form-field';
import { MatOption, MatSelect, MatSelectTrigger } from '@angular/material/select';
import { CampoTexto } from '../../../compartido/campo-texto/campo-texto';
import { enfocarPrimerInvalido } from '../../../core/formularios/foco';
import { mensajeDeErrores, TIPOS_DOCUMENTO } from '../../../core/formularios/validadores';
import { GrupoIdentificacion } from '../formularios-registro';

@Component({
  selector: 'app-paso-identificacion',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatIcon,
    MatOption,
    MatSelect,
    MatSelectTrigger,
    CampoTexto,
  ],
  templateUrl: './paso-identificacion.html',
  styleUrl: './paso-identificacion.scss',
})
export class PasoIdentificacion {
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly titulo = viewChild.required<ElementRef<HTMLElement>>('titulo');

  readonly grupo = input.required<GrupoIdentificacion>();
  /** Si es true, el foco va al título del paso al mostrarse (al cambiar de paso). */
  readonly enfocarTitulo = input(false);
  readonly continuar = output<void>();

  protected readonly tipos = TIPOS_DOCUMENTO;

  constructor() {
    afterNextRender(() => {
      if (this.enfocarTitulo()) {
        this.titulo().nativeElement.focus();
      }
    });
  }

  protected abreviatura(): string {
    const valor = this.grupo().controls.tipoDocumento.value;
    return this.tipos.find((t) => t.valor === valor)?.abreviatura ?? '';
  }

  protected mensajeTipo(): string | null {
    return mensajeDeErrores(this.grupo().controls.tipoDocumento.errors);
  }

  /** El formato del documento depende del tipo: se vuelve a validar al cambiarlo. */
  protected cambioTipo(): void {
    this.grupo().controls.dni.updateValueAndValidity();
  }

  protected avanzar(): void {
    const grupo = this.grupo();
    grupo.markAllAsTouched();
    if (grupo.invalid) {
      afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
        injector: this.injector,
      });
      return;
    }
    this.continuar.emit();
  }
}
