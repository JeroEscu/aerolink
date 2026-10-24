import { Component, ElementRef, Injector, afterNextRender, inject, signal } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { DateAdapter, MAT_DATE_FORMATS, MAT_DATE_LOCALE } from '@angular/material/core';
import {
  MatDatepicker,
  MatDatepickerInput,
  MatDatepickerToggle,
} from '@angular/material/datepicker';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatSuffix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatOption, MatSelect } from '@angular/material/select';
import { Router } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import { CampoContrasena } from '../../compartido/campo-contrasena/campo-contrasena';
import { CampoTexto } from '../../compartido/campo-texto/campo-texto';
import { DialogoDatosPersonales } from '../../compartido/dialogo-datos-personales/dialogo-datos-personales';
import { ReglasContrasena } from '../../compartido/reglas-contrasena/reglas-contrasena';
import { agregarLugarNacimiento } from '../../compartido/selector-lugar-nacimiento/lugar-nacimiento';
import { SelectorLugarNacimiento } from '../../compartido/selector-lugar-nacimiento/selector-lugar-nacimiento';
import { SelectorImagen } from '../../compartido/selector-imagen/selector-imagen';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../core/errores/error-api';
import { AdaptadorFecha, FORMATOS_FECHA } from '../../core/formularios/adaptador-fecha';
import { ErroresServidor } from '../../core/formularios/errores-servidor';
import { enfocarPrimerInvalido } from '../../core/formularios/foco';
import {
  fechaAIso,
  fechaMinimaDeNacimiento,
  GENEROS,
  hoyEnColombia,
  mayorDeEdad,
  mensajeDeErrores,
  normalizarDocumento,
  TIPOS_DOCUMENTO,
} from '../../core/formularios/validadores';
import { SesionService } from '../../core/sesion/sesion.service';
import {
  crearGrupoConfirmar,
  crearGrupoCuentaSinCorreo,
  crearGrupoDatos,
  crearGrupoIdentificacion,
} from '../registro/formularios-registro';

export const MENSAJE_ACEPTAR_DATOS =
  'Debes aceptar el tratamiento de tus datos personales para activar la cuenta.';

/**
 * «Completa tu registro» (HU-7, CU-07): el administrador creado por root escribe sus datos, elige su
 * usuario definitivo y su contraseña, y activa la cuenta. Un solo formulario; reutiliza los grupos
 * y componentes del registro de cliente. Los errores del servidor van al campo que corresponde.
 */
@Component({
  selector: 'app-completar-registro',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatCheckbox,
    MatDatepicker,
    MatDatepickerInput,
    MatDatepickerToggle,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatOption,
    MatProgressSpinner,
    MatSelect,
    MatSuffix,
    Aviso,
    CampoContrasena,
    CampoTexto,
    ReglasContrasena,
    SelectorImagen,
    SelectorLugarNacimiento,
  ],
  providers: [
    // Fechas en dd/mm/aaaa (plan 002 §5): sin dependencias nuevas.
    { provide: MAT_DATE_LOCALE, useValue: 'es-CO' },
    { provide: DateAdapter, useClass: AdaptadorFecha },
    { provide: MAT_DATE_FORMATS, useValue: FORMATOS_FECHA },
  ],
  templateUrl: './completar-registro.html',
  styleUrl: './completar-registro.scss',
})
export class CompletarRegistro {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly dialogo = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly servidor = new ErroresServidor();
  protected readonly formulario = new FormGroup({
    identificacion: crearGrupoIdentificacion(this.servidor),
    datos: crearGrupoDatos(this.servidor),
    cuenta: crearGrupoCuentaSinCorreo(this.servidor),
    confirmar: crearGrupoConfirmar(this.servidor),
  });

  protected readonly tipos = TIPOS_DOCUMENTO;
  protected readonly generos = GENEROS;
  protected readonly hoy = hoyEnColombia();
  protected readonly fechaMinima = fechaMinimaDeNacimiento();
  protected readonly mensajeAceptar = MENSAJE_ACEPTAR_DATOS;

  protected readonly enviando = signal(false);
  protected readonly errorGeneral = signal<string | null>(null);

  constructor() {
    // Edad mínima solo para el administrador: el grupo de datos se comparte con el registro del cliente.
    const fecha = this.formulario.controls.datos.controls.fechaNacimiento;
    fecha.addValidators(mayorDeEdad());
    fecha.updateValueAndValidity();
  }

  protected mensajeTipo(): string | null {
    return mensajeDeErrores(this.formulario.controls.identificacion.controls.tipoDocumento.errors);
  }

  protected mensajeDatos(campo: 'fechaNacimiento' | 'genero'): string | null {
    return mensajeDeErrores(this.formulario.controls.datos.controls[campo].errors);
  }

  /** El formato del documento depende del tipo: se vuelve a validar al cambiarlo. */
  protected cambioTipo(): void {
    this.formulario.controls.identificacion.controls.dni.updateValueAndValidity();
  }

  /** «Otro» pide un texto; con cualquier otro género ya no se exige. */
  protected cambioGenero(): void {
    this.formulario.controls.datos.controls.generoOtro.updateValueAndValidity();
  }

  protected esOtro(): boolean {
    return this.formulario.controls.datos.controls.genero.value === 'OTRO';
  }

  protected mostrarErrorAceptar(): boolean {
    const control = this.formulario.controls.confirmar.controls.aceptaTratamientoDatos;
    return control.invalid && control.touched;
  }

  /** Abre el diálogo sin marcar ni desmarcar la casilla en cuyo texto está el enlace. */
  protected abrirTratamientoDeDatos(evento: Event): void {
    evento.preventDefault();
    evento.stopPropagation();
    this.dialogo.open(DialogoDatosPersonales, {
      autoFocus: 'first-heading',
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
    });
  }

  protected async activar(): Promise<void> {
    this.errorGeneral.set(null);
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      this.enfocarError();
      return;
    }

    this.enviando.set(true);
    try {
      await this.sesion.completarRegistro(this.construirFormData());
    } catch (err) {
      this.mostrarError(err);
      return;
    } finally {
      this.enviando.set(false);
    }
    await this.router.navigateByUrl(this.sesion.rutaDeInicio());
  }

  /** Arma el cuerpo `multipart/form-data`: sin correo, suscripción ni dirección de facturación (CC3). */
  private construirFormData(): FormData {
    const { identificacion, datos, cuenta, confirmar } = this.formulario.getRawValue();
    const cuerpo = new FormData();
    cuerpo.append('tipoDocumento', identificacion.tipoDocumento);
    cuerpo.append('dni', normalizarDocumento(identificacion.dni));
    cuerpo.append('nombres', identificacion.nombres.trim());
    cuerpo.append('apellidos', identificacion.apellidos.trim());
    cuerpo.append('fechaNacimiento', datos.fechaNacimiento ? fechaAIso(datos.fechaNacimiento) : '');
    agregarLugarNacimiento(cuerpo, datos);
    cuerpo.append('genero', datos.genero);
    if (datos.genero === 'OTRO') {
      cuerpo.append('generoOtro', datos.generoOtro.trim());
    }
    cuerpo.append('usuario', cuenta.usuario.trim().toLowerCase());
    cuerpo.append('contrasena', cuenta.contrasena);
    cuerpo.append('aceptaTratamientoDatos', String(confirmar.aceptaTratamientoDatos));
    if (confirmar.imagen) {
      cuerpo.append('imagen', confirmar.imagen);
    }
    return cuerpo;
  }

  /** Reparte el error del servidor: por campo (con el foco en el primero), o un aviso general. */
  private mostrarError(err: unknown): void {
    let hubo = false;
    for (const { campo, mensaje } of erroresDeCampo(err)) {
      const control = this.controlDeCampo(campo);
      if (control === undefined) {
        continue;
      }
      this.servidor.poner(campo, control, mensaje);
      hubo = true;
    }
    if (hubo) {
      this.enfocarError();
      return;
    }

    const codigo = codigoDeError(err);
    if (codigo === 'ARCHIVO_INVALIDO' || codigo === 'CARGA_DEMASIADO_GRANDE') {
      const imagen = this.formulario.controls.confirmar.controls.imagen;
      this.servidor.poner('imagen', imagen, mensajeDeError(err));
      return;
    }
    this.errorGeneral.set(mensajeDeError(err));
  }

  private controlDeCampo(campo: string) {
    const { identificacion, datos, cuenta, confirmar } = this.formulario.controls;
    for (const grupo of [identificacion, datos, cuenta, confirmar] as FormGroup[]) {
      const control = grupo.get(campo);
      if (control) {
        return control;
      }
    }
    return undefined;
  }

  private enfocarError(): void {
    afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
      injector: this.injector,
    });
  }
}
