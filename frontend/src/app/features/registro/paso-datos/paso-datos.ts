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
import { DateAdapter, MAT_DATE_FORMATS, MAT_DATE_LOCALE } from '@angular/material/core';
import {
  MatDatepicker,
  MatDatepickerInput,
  MatDatepickerToggle,
} from '@angular/material/datepicker';
import { MatError, MatFormField, MatSuffix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { CampoTexto } from '../../../compartido/campo-texto/campo-texto';
import { SelectorLugarNacimiento } from '../../../compartido/selector-lugar-nacimiento/selector-lugar-nacimiento';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../../core/formularios/adaptador-fecha';
import { enfocarPrimerInvalido } from '../../../core/formularios/foco';
import {
  fechaMinimaDeNacimiento,
  GENEROS,
  hoyEnColombia,
  mensajeDeErrores,
} from '../../../core/formularios/validadores';
import { GrupoDatosCliente } from '../formularios-registro';

@Component({
  selector: 'app-paso-datos',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatDatepicker,
    MatDatepickerInput,
    MatDatepickerToggle,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatOption,
    MatSelect,
    MatSuffix,
    CampoTexto,
    SelectorLugarNacimiento,
  ],
  providers: [
    // Fechas en dd/mm/aaaa: sin dependencias nuevas.
    { provide: MAT_DATE_LOCALE, useValue: 'es-CO' },
    { provide: DateAdapter, useClass: AdaptadorFecha },
    { provide: MAT_DATE_FORMATS, useValue: FORMATOS_FECHA },
  ],
  templateUrl: './paso-datos.html',
  styleUrl: './paso-datos.scss',
})
export class PasoDatos {
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly titulo = viewChild.required<ElementRef<HTMLElement>>('titulo');

  readonly grupo = input.required<GrupoDatosCliente>();
  /** Si es true, el foco va al título del paso al mostrarse (al cambiar de paso). */
  readonly enfocarTitulo = input(false);
  readonly continuar = output<void>();
  readonly atras = output<void>();

  protected readonly generos = GENEROS;
  protected readonly hoy = hoyEnColombia();
  protected readonly fechaMinima = fechaMinimaDeNacimiento();

  constructor() {
    afterNextRender(() => {
      if (this.enfocarTitulo()) {
        this.titulo().nativeElement.focus();
      }
    });
  }

  protected mensaje(campo: 'fechaNacimiento' | 'genero'): string | null {
    return mensajeDeErrores(this.grupo().controls[campo].errors);
  }

  /** «Otro» pide un texto; con cualquier otro género ya no se exige. */
  protected cambioGenero(): void {
    this.grupo().controls.generoOtro.updateValueAndValidity();
  }

  protected esOtro(): boolean {
    return this.grupo().controls.genero.value === 'OTRO';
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
