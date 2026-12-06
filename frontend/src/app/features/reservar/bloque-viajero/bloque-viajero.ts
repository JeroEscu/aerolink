import { Component, computed, input, output } from '@angular/core';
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
import { AdaptadorFecha, FORMATOS_FECHA } from '../../../core/formularios/adaptador-fecha';
import {
  fechaMinimaDeNacimiento,
  GENEROS,
  hoyEnColombia,
  mensajeDeErrores,
  TIPOS_DOCUMENTO,
} from '../../../core/formularios/validadores';
import { GrupoViajero, recortarTelefono } from '../validadores-viajero';

type CampoSelector = 'tipoDocumento' | 'fechaNacimiento' | 'genero';

/**
 * Un viajero (`HU15-V7`): tarjeta con los 10 campos de B3 en dos columnas (una en móvil), etiqueta
 * fija encima y el contacto de emergencia en su propio subtítulo. «Usar mis datos» solo se ofrece en
 * el viajero 1 y avisa al padre, que es quien conoce el perfil.
 */
@Component({
  selector: 'app-bloque-viajero',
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
  ],
  providers: [
    // Fechas en dd/mm/aaaa: sin dependencias nuevas.
    { provide: MAT_DATE_LOCALE, useValue: 'es-CO' },
    { provide: DateAdapter, useClass: AdaptadorFecha },
    { provide: MAT_DATE_FORMATS, useValue: FORMATOS_FECHA },
  ],
  templateUrl: './bloque-viajero.html',
  styleUrl: './bloque-viajero.scss',
})
export class BloqueViajero {
  readonly grupo = input.required<GrupoViajero>();
  /** Posición del viajero, desde 0 */
  readonly indice = input.required<number>();
  readonly conUsarMisDatos = input(false);
  /** «Usar mis datos» está leyendo el perfil */
  readonly cargandoPerfil = input(false);
  readonly usarMisDatos = output<void>();

  protected readonly tipos = TIPOS_DOCUMENTO;
  protected readonly generos = GENEROS;
  protected readonly hoy = hoyEnColombia();
  protected readonly fechaMinima = fechaMinimaDeNacimiento();

  protected readonly numero = computed(() => this.indice() + 1);
  /** Prefijo único de los ids de este viajero (etiquetas, ayudas y errores) */
  protected readonly id = computed(() => `viajero-${this.numero()}`);
  protected readonly esOtro = computed(() => this.grupo().controls.genero.value === 'OTRO');

  protected mensaje(campo: CampoSelector): string | null {
    return mensajeDeErrores(this.grupo().controls[campo].errors);
  }

  /** El número de documento depende del tipo: se vuelve a validar al cambiarlo. */
  protected cambioTipo(): void {
    this.grupo().controls.documento.updateValueAndValidity();
  }

  /** Un teléfono admite como máximo 15 dígitos: si se escribe o pega de más, se descartan. */
  protected recortarTelefono(campo: 'telefono' | 'telefonoContacto'): void {
    const control = this.grupo().controls[campo];
    const recortado = recortarTelefono(control.value);
    if (recortado !== control.value) {
      control.setValue(recortado);
    }
  }

  /** «Otro» pide un texto; con cualquier otro género ya no se exige. */
  protected cambioGenero(): void {
    this.grupo().controls.generoOtro.updateValueAndValidity();
  }
}
