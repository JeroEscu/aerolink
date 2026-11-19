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
import { Router, RouterLink } from '@angular/router';
import { AccesoLayout } from '../../compartido/acceso-layout/acceso-layout';
import { Aviso } from '../../compartido/aviso/aviso';
import { CampoContrasena } from '../../compartido/campo-contrasena/campo-contrasena';
import { CampoTexto } from '../../compartido/campo-texto/campo-texto';
import { CaptchaTurnstile } from '../../compartido/captcha-turnstile/captcha-turnstile';
import { SelectorAcceso } from '../../compartido/selector-acceso/selector-acceso';
import { codigoDeError, mensajeDeError } from '../../core/errores/error-api';
import { ErroresServidor } from '../../core/formularios/errores-servidor';
import { enfocarPrimerInvalido } from '../../core/formularios/foco';
import { obligatorioSinEspacios } from '../../core/formularios/validadores';
import { RUTA_RECUPERAR_CONTRASENA, RUTA_REGISTRO } from '../../core/rutas';
import { SesionService } from '../../core/sesion/sesion.service';

export const MENSAJE_CIERRE_INACTIVIDAD = 'Tu sesión se cerró por inactividad.';
export const MENSAJE_CUENTA_NO_DISPONIBLE = 'Tu cuenta no está disponible.';
export const MENSAJE_COMPLETAR_CAPTCHA = 'Completa la verificación de seguridad para continuar.';

/** Error del servidor que se muestra como aviso en bloque, no bajo un campo. */
interface AvisoLogin {
  tipo: 'bloqueada' | 'general';
  mensaje: string;
}

/**
 * Inicio de sesión (HU-2, CU-02). Un solo campo acepta usuario o correo. Cada error del
 * servidor aparece en su lugar: usuario inexistente bajo el identificador, contraseña incorrecta
 * bajo la contraseña, y cuenta bloqueada o no disponible como aviso en bloque.
 */
@Component({
  selector: 'app-iniciar-sesion',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatAnchor,
    MatButton,
    MatIcon,
    MatProgressSpinner,
    AccesoLayout,
    Aviso,
    CampoContrasena,
    CampoTexto,
    CaptchaTurnstile,
    SelectorAcceso,
  ],
  templateUrl: './iniciar-sesion.html',
  styleUrl: './iniciar-sesion.scss',
})
export class IniciarSesion {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly titulo = viewChild.required<ElementRef<HTMLElement>>('titulo');
  private readonly captcha = viewChild.required(CaptchaTurnstile);
  private readonly avisoBloqueo = viewChild<ElementRef<HTMLElement>>('avisoBloqueo');

  private readonly servidor = new ErroresServidor();
  protected readonly formulario = new FormGroup({
    identificador: new FormControl('', {
      nonNullable: true,
      validators: [obligatorioSinEspacios, this.servidor.validador('identificador')],
    }),
    contrasena: new FormControl('', {
      nonNullable: true,
      validators: [obligatorioSinEspacios, this.servidor.validador('contrasena')],
    }),
  });

  protected readonly rutaRecuperar = RUTA_RECUPERAR_CONTRASENA;
  protected readonly rutaRegistro = RUTA_REGISTRO;
  protected readonly mensajeCaptcha = MENSAJE_COMPLETAR_CAPTCHA;
  protected readonly mensajeCierre = MENSAJE_CIERRE_INACTIVIDAD;
  protected readonly mensajeNoDisponible = MENSAJE_CUENTA_NO_DISPONIBLE;

  protected readonly enviando = signal(false);
  protected readonly faltaCaptcha = signal(false);
  protected readonly aviso = signal<AvisoLogin | null>(null);
  /** Aviso informativo de la pantalla: la sesión se cerró por inactividad. */
  protected readonly cierrePorInactividad = signal(false);
  /** Aviso de esta llegada: root desactivó o eliminó la cuenta mientras había sesión (HU-8.4). */
  protected readonly cuentaNoDisponible = signal(false);
  /** Aviso de éxito de esta llegada (HU-3.6: contraseña restablecida), o null. */
  protected readonly avisoExito: string | null;

  constructor() {
    // Se lee una vez: el motivo es de esta llegada a la pantalla, no de las siguientes.
    const motivo = this.sesion.motivoCierre();
    this.sesion.motivoCierre.set(null);
    this.cierrePorInactividad.set(motivo === 'inactividad');
    this.cuentaNoDisponible.set(motivo === 'cuenta-no-disponible');
    this.avisoExito = this.sesion.avisoExito();
    this.sesion.avisoExito.set(null);
    // HU-2.8: tras cerrar la sesión, el foco queda en el título. En una carga normal no se roba.
    if (motivo !== null || this.avisoExito !== null) {
      afterNextRender(() => this.titulo().nativeElement.focus());
    }
  }

  protected async entrar(): Promise<void> {
    const { identificador, contrasena } = this.formulario.controls;
    this.servidor.limpiar('identificador', identificador);
    this.servidor.limpiar('contrasena', contrasena);
    this.aviso.set(null);
    // Los avisos de llegada ya cumplieron: no se muestran junto a la respuesta del servidor.
    this.cierrePorInactividad.set(false);
    this.cuentaNoDisponible.set(false);

    this.formulario.markAllAsTouched();
    const token = this.captcha().token();
    this.faltaCaptcha.set(token === null);
    if (this.formulario.invalid || token === null) {
      afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
        injector: this.injector,
      });
      return;
    }

    this.enviando.set(true);
    try {
      await this.sesion.iniciarSesion(identificador.value, contrasena.value, token);
    } catch (err) {
      this.mostrarError(err);
      return;
    } finally {
      this.enviando.set(false);
      // Un token de CAPTCHA sirve una sola vez, sea cual sea la respuesta (HU-2.2).
      this.captcha().reiniciar();
    }
    await this.router.navigateByUrl(this.sesion.rutaTrasEntrar());
  }

  private mostrarError(err: unknown): void {
    const { identificador, contrasena } = this.formulario.controls;
    switch (codigoDeError(err)) {
      case 'USUARIO_NO_EXISTE':
        this.servidor.poner('identificador', identificador, mensajeDeError(err));
        this.enfocarSiguiente('#identificador');
        return;
      case 'CONTRASENA_INCORRECTA':
        this.servidor.poner('contrasena', contrasena, mensajeDeError(err));
        this.enfocarSiguiente('#contrasena');
        return;
      case 'CUENTA_BLOQUEADA':
        this.aviso.set({ tipo: 'bloqueada', mensaje: mensajeDeError(err) });
        this.mostrarAvisoBloqueo();
        return;
      default:
        this.aviso.set({ tipo: 'general', mensaje: mensajeDeError(err) });
    }
  }

  /**
   * En pantallas bajas el aviso queda debajo del botón, fuera de vista. Se trae a la vista
   * (sin animación si la persona pide menos movimiento) y recibe el foco para que se anuncie.
   */
  private mostrarAvisoBloqueo(): void {
    afterNextRender(
      () => {
        const contenedor = this.avisoBloqueo()?.nativeElement;
        if (contenedor === undefined) {
          return;
        }
        const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
        contenedor.scrollIntoView({ block: 'center', behavior: reducido ? 'auto' : 'smooth' });
        contenedor.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  private enfocarSiguiente(selector: string): void {
    afterNextRender(
      () => this.anfitrion.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }
}
