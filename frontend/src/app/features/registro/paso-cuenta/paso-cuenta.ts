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
import { Aviso } from '../../../compartido/aviso/aviso';
import { CampoContrasena } from '../../../compartido/campo-contrasena/campo-contrasena';
import { CampoTexto } from '../../../compartido/campo-texto/campo-texto';
import { ReglasContrasena } from '../../../compartido/reglas-contrasena/reglas-contrasena';
import { enfocarPrimerInvalido } from '../../../core/formularios/foco';
import { GrupoCuenta } from '../formularios-registro';

@Component({
  selector: 'app-paso-cuenta',
  imports: [ReactiveFormsModule, MatButton, Aviso, CampoTexto, CampoContrasena, ReglasContrasena],
  templateUrl: './paso-cuenta.html',
  styleUrl: './paso-cuenta.scss',
})
export class PasoCuenta {
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly titulo = viewChild.required<ElementRef<HTMLElement>>('titulo');

  readonly grupo = input.required<GrupoCuenta>();
  readonly enfocarTitulo = input(false);
  readonly continuar = output<void>();
  readonly atras = output<void>();

  constructor() {
    afterNextRender(() => {
      if (this.enfocarTitulo()) {
        this.titulo().nativeElement.focus();
      }
    });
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
