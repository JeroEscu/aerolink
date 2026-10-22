import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Aviso } from '../../../compartido/aviso/aviso';
import { CaptchaTurnstile } from '../../../compartido/captcha-turnstile/captcha-turnstile';
import { DialogoDatosPersonales } from '../../../compartido/dialogo-datos-personales/dialogo-datos-personales';
import { enfocarPrimerInvalido } from '../../../core/formularios/foco';
import { errorDeImagen, mensajeDeErrores } from '../../../core/formularios/validadores';
import { GrupoConfirmar } from '../formularios-registro';

export const MENSAJE_ACEPTAR_DATOS =
  'Debes aceptar el tratamiento de tus datos personales para crear la cuenta.';
export const MENSAJE_COMPLETAR_CAPTCHA = 'Completa la verificación de seguridad para continuar.';

/** Paso 4: foto opcional, aviso de datos no editables, casillas y CAPTCHA (HU-1.5 a HU-1.8). */
@Component({
  selector: 'app-paso-confirmar',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatCheckbox,
    MatIcon,
    MatProgressSpinner,
    Aviso,
    CaptchaTurnstile,
  ],
  templateUrl: './paso-confirmar.html',
  styleUrl: './paso-confirmar.scss',
})
export class PasoConfirmar implements OnInit {
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly dialogo = inject(MatDialog);
  private readonly titulo = viewChild.required<ElementRef<HTMLElement>>('titulo');
  private readonly botonSubir = viewChild('subir', { read: ElementRef<HTMLElement> });
  private readonly captcha = viewChild.required(CaptchaTurnstile);

  readonly grupo = input.required<GrupoConfirmar>();
  readonly enfocarTitulo = input(false);
  /** Mientras se envía, el botón principal se deshabilita y muestra el spinner. */
  readonly enviando = input(false);
  /** Error que no pertenece a ningún campo (CAPTCHA rechazado, sin conexión…). */
  readonly errorGeneral = input<string | null>(null);
  readonly atras = output<void>();
  /** Emite el token del CAPTCHA cuando el paso es válido. */
  readonly crearCuenta = output<string>();

  protected readonly errorImagen = signal<string | null>(null);
  protected readonly fotoQuitada = signal(false);
  protected readonly vista = signal<string | null>(null);
  protected readonly falta = signal<'captcha' | null>(null);
  protected readonly mensajeAceptar = MENSAJE_ACEPTAR_DATOS;
  protected readonly mensajeCaptcha = MENSAJE_COMPLETAR_CAPTCHA;

  constructor() {
    afterNextRender(() => {
      if (this.enfocarTitulo()) {
        this.titulo().nativeElement.focus();
      }
    });
    inject(DestroyRef).onDestroy(() => this.liberarVista());
  }

  ngOnInit(): void {
    // Al volver desde otro paso, la foto elegida se vuelve a mostrar.
    const archivo = this.grupo().controls.imagen.value;
    if (archivo) {
      this.vista.set(URL.createObjectURL(archivo));
    }
  }

  /** Vuelve a pedir la verificación (un token de CAPTCHA sirve una sola vez). */
  reiniciarCaptcha(): void {
    this.captcha().reiniciar();
  }

  protected mensajeImagen(): string | null {
    return this.errorImagen() ?? mensajeDeErrores(this.grupo().controls.imagen.errors);
  }

  protected mostrarErrorAceptar(): boolean {
    const control = this.grupo().controls.aceptaTratamientoDatos;
    return control.invalid && control.touched;
  }

  protected elegirArchivo(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0] ?? null;
    // Se vacía para poder elegir de nuevo el mismo archivo.
    entrada.value = '';
    if (archivo === null) {
      return;
    }
    this.liberarVista();
    const error = errorDeImagen(archivo);
    if (error !== null) {
      this.grupo().controls.imagen.setValue(null);
      this.errorImagen.set(error);
      return;
    }
    this.errorImagen.set(null);
    this.fotoQuitada.set(false);
    this.grupo().controls.imagen.setValue(archivo);
    this.vista.set(URL.createObjectURL(archivo));
  }

  protected quitarFoto(): void {
    this.liberarVista();
    this.errorImagen.set(null);
    this.grupo().controls.imagen.setValue(null);
    this.fotoQuitada.set(true);
    // «Quitar» desaparece: el foco pasa a «Subir» para no caer en <body>.
    this.botonSubir()?.nativeElement.focus();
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

  protected crear(): void {
    const grupo = this.grupo();
    grupo.markAllAsTouched();
    const token = this.captcha().token();
    this.falta.set(token === null ? 'captcha' : null);
    if (grupo.invalid || token === null) {
      afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
        injector: this.injector,
      });
      return;
    }
    this.crearCuenta.emit(token);
  }

  private liberarVista(): void {
    const url = this.vista();
    if (url !== null) {
      URL.revokeObjectURL(url);
      this.vista.set(null);
    }
  }
}
