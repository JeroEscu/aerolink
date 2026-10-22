import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { AccesoLayout } from '../../compartido/acceso-layout/acceso-layout';
import { Aviso } from '../../compartido/aviso/aviso';
import { CampoTexto } from '../../compartido/campo-texto/campo-texto';
import { CaptchaTurnstile } from '../../compartido/captcha-turnstile/captcha-turnstile';
import { erroresDeCampo, mensajeDeError } from '../../core/errores/error-api';
import { ErroresServidor } from '../../core/formularios/errores-servidor';
import { enfocarPrimerInvalido } from '../../core/formularios/foco';
import { correoValido, obligatorioSinEspacios } from '../../core/formularios/validadores';
import { RUTA_INICIAR_SESION } from '../../core/rutas';
import { RecuperacionService } from '../../core/sesion/recuperacion.service';

export const MENSAJE_COMPLETAR_CAPTCHA = 'Completa la verificación de seguridad para continuar.';

/**
 * Solicitud del enlace de recuperación (HU-3, CU-03). La respuesta es siempre la misma exista o no
 * la cuenta: al recibirla, el aviso neutro reemplaza el formulario.
 */
@Component({
  selector: 'app-recuperar-contrasena',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatAnchor,
    MatButton,
    MatIcon,
    MatProgressSpinner,
    AccesoLayout,
    Aviso,
    CampoTexto,
    CaptchaTurnstile,
  ],
  templateUrl: './recuperar-contrasena.html',
  styleUrl: './recuperar-contrasena.scss',
})
export class RecuperarContrasena {
  private readonly recuperacion = inject(RecuperacionService);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly resultado = viewChild<ElementRef<HTMLElement>>('resultado');
  private readonly captcha = viewChild(CaptchaTurnstile);

  private readonly servidor = new ErroresServidor();
  protected readonly formulario = new FormGroup({
    correo: new FormControl('', {
      nonNullable: true,
      validators: [obligatorioSinEspacios, correoValido, this.servidor.validador('correo')],
    }),
  });

  protected readonly rutaIniciarSesion = RUTA_INICIAR_SESION;
  protected readonly mensajeCaptcha = MENSAJE_COMPLETAR_CAPTCHA;

  protected readonly enviando = signal(false);
  protected readonly faltaCaptcha = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Mensaje neutro del servidor; cuando existe, reemplaza el formulario (HU-3.1 y 3.2). */
  protected readonly mensajeEnviado = signal<string | null>(null);

  protected async enviar(): Promise<void> {
    const { correo } = this.formulario.controls;
    this.servidor.limpiar('correo', correo);
    this.error.set(null);

    this.formulario.markAllAsTouched();
    const token = this.captcha()?.token() ?? null;
    this.faltaCaptcha.set(token === null);
    if (this.formulario.invalid || token === null) {
      afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
        injector: this.injector,
      });
      return;
    }

    this.enviando.set(true);
    try {
      const mensaje = await this.recuperacion.solicitar(correo.value, token);
      this.mensajeEnviado.set(mensaje);
      afterNextRender(() => this.resultado()?.nativeElement.focus(), { injector: this.injector });
    } catch (err) {
      this.mostrarError(err);
      // Un token de CAPTCHA sirve una sola vez, sea cual sea la respuesta (HU-3.3).
      this.captcha()?.reiniciar();
    } finally {
      this.enviando.set(false);
    }
  }

  private mostrarError(err: unknown): void {
    const { correo } = this.formulario.controls;
    const delCorreo = erroresDeCampo(err).find((e) => e.campo === 'correo');
    if (delCorreo !== undefined) {
      this.servidor.poner('correo', correo, delCorreo.mensaje);
      afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
        injector: this.injector,
      });
      return;
    }
    this.error.set(mensajeDeError(err));
  }
}
