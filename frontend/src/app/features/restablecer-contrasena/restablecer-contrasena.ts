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
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccesoLayout } from '../../compartido/acceso-layout/acceso-layout';
import { Aviso } from '../../compartido/aviso/aviso';
import { CampoContrasena } from '../../compartido/campo-contrasena/campo-contrasena';
import { ReglasContrasena } from '../../compartido/reglas-contrasena/reglas-contrasena';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../core/errores/error-api';
import { ErroresServidor } from '../../core/formularios/errores-servidor';
import { enfocarPrimerInvalido } from '../../core/formularios/foco';
import { contrasenaValida, obligatorioSinEspacios } from '../../core/formularios/validadores';
import { RUTA_INICIAR_SESION, RUTA_RECUPERAR_CONTRASENA } from '../../core/rutas';
import {
  MENSAJE_CONTRASENA_ACTUALIZADA,
  RecuperacionService,
} from '../../core/sesion/recuperacion.service';
import { SesionService } from '../../core/sesion/sesion.service';

export const MENSAJE_ENLACE_INVALIDO = 'El enlace no es válido o ya venció. Solicita uno nuevo.';

/** `invalido`: el enlace no sirve; `fallo`: no se pudo comprobar (sin conexión, error del servidor). */
type Estado = 'verificando' | 'invalido' | 'fallo' | 'listo';

/**
 * Nueva contraseña (HU-3.6 a 3.8). Al abrir lee el token de la URL, lo quita de ella (con
 * `replaceUrl`, para que no quede en el historial) y comprueba el enlace. Tras restablecer lleva al
 * inicio de sesión con un aviso de éxito, sin iniciar sesión.
 */
@Component({
  selector: 'app-restablecer-contrasena',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatAnchor,
    MatButton,
    MatProgressSpinner,
    AccesoLayout,
    Aviso,
    CampoContrasena,
    ReglasContrasena,
  ],
  templateUrl: './restablecer-contrasena.html',
  styleUrl: './restablecer-contrasena.scss',
})
export class RestablecerContrasena {
  private readonly recuperacion = inject(RecuperacionService);
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');

  /** El token vive solo en memoria desde que se quita de la URL. */
  private readonly token: string | null;

  private readonly servidor = new ErroresServidor();
  protected readonly formulario = new FormGroup({
    contrasena: new FormControl('', {
      nonNullable: true,
      validators: [obligatorioSinEspacios, contrasenaValida, this.servidor.validador('contrasena')],
    }),
  });

  protected readonly rutaRecuperar = RUTA_RECUPERAR_CONTRASENA;
  protected readonly rutaIniciarSesion = RUTA_INICIAR_SESION;

  protected readonly estado = signal<Estado>('verificando');
  protected readonly mensajeEnlace = signal(MENSAJE_ENLACE_INVALIDO);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Con el enlace vencido a mitad del envío, el aviso ofrece pedir uno nuevo (HU-3.8). */
  protected readonly enlaceVencido = signal(false);

  constructor() {
    const token = inject(ActivatedRoute).snapshot.queryParamMap.get('token');
    this.token = token !== null && token.trim() !== '' ? token : null;
    if (this.token !== null) {
      // El token sale de la URL y del historial.
      void this.router.navigate([], { replaceUrl: true, queryParams: {} });
    }
    void this.verificar();
  }

  protected async verificar(): Promise<void> {
    if (this.token === null) {
      this.marcarInvalido(MENSAJE_ENLACE_INVALIDO);
      return;
    }
    this.estado.set('verificando');
    try {
      await this.recuperacion.verificar(this.token);
      this.estado.set('listo');
      afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
    } catch (err) {
      if (codigoDeError(err) === 'ENLACE_INVALIDO') {
        this.marcarInvalido(mensajeDeError(err));
      } else {
        this.mensajeEnlace.set(mensajeDeError(err));
        this.estado.set('fallo');
      }
    }
  }

  protected async guardar(): Promise<void> {
    const { contrasena } = this.formulario.controls;
    this.servidor.limpiar('contrasena', contrasena);
    this.error.set(null);
    this.enlaceVencido.set(false);

    this.formulario.markAllAsTouched();
    if (this.formulario.invalid || this.token === null) {
      afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
        injector: this.injector,
      });
      return;
    }

    this.enviando.set(true);
    try {
      const mensaje = await this.recuperacion.restablecer(this.token, contrasena.value);
      this.sesion.avisoExito.set(mensaje || MENSAJE_CONTRASENA_ACTUALIZADA);
    } catch (err) {
      this.mostrarError(err);
      return;
    } finally {
      this.enviando.set(false);
    }
    await this.router.navigateByUrl(RUTA_INICIAR_SESION);
  }

  private mostrarError(err: unknown): void {
    const { contrasena } = this.formulario.controls;
    if (codigoDeError(err) === 'ENLACE_INVALIDO') {
      // El enlace venció o se usó mientras se escribía (HU-3.8).
      this.error.set(mensajeDeError(err));
      this.enlaceVencido.set(true);
      return;
    }
    // Formato inválido (HU-3.7): el mensaje va bajo el campo y el enlace sigue sirviendo.
    const delCampo = erroresDeCampo(err).find((e) => e.campo === 'contrasena');
    if (delCampo !== undefined) {
      this.servidor.poner('contrasena', contrasena, delCampo.mensaje);
      afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
        injector: this.injector,
      });
      return;
    }
    this.error.set(mensajeDeError(err));
  }

  private marcarInvalido(mensaje: string): void {
    this.mensajeEnlace.set(mensaje);
    this.estado.set('invalido');
  }
}
