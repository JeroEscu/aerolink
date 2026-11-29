import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ScrollStrategyOptions } from '@angular/cdk/overlay';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  OnDestroy,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatFormField } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Aviso } from '../../compartido/aviso/aviso';
import { codigoDeError, mensajeDeError } from '../../core/errores/error-api';
import {
  errorDeMensaje,
  longitudMensaje,
  MENSAJE_ERROR_LARGO,
  MENSAJE_ERROR_VACIO,
  MENSAJE_ESPERA_RESPUESTA,
  MENSAJE_MAX_CARACTERES,
  MENSAJES_PENDIENTES_MAX,
} from '../../core/mensajes/constantes-mensajes';
import { ContadorMensajesService } from '../../core/mensajes/contador-mensajes.service';
import { MensajesApiService } from '../../core/mensajes/mensajes-api.service';
import { PanelMensajesService } from '../../core/mensajes/panel-mensajes.service';
import { MensajeMuro } from '../../core/modelos/mensaje';
import { SesionService } from '../../core/sesion/sesion.service';
import { MuroMensajes } from './muro-mensajes';

const CODIGO_LIMITE = 'LIMITE_MENSAJES_PENDIENTES';

/** Error en vivo: solo el exceso de longitud. El vacío se marca al intentar enviar. */
function validarLargo(control: { value: string }): ValidationErrors | null {
  return longitudMensaje(control.value.trim()) > MENSAJE_MAX_CARACTERES ? { largo: true } : null;
}

/**
 * Panel de mensajes del cliente (HU-28): modal con velo y foco atrapado, lateral de 480 px en
 * escritorio y pantalla completa en móvil. Se monta en `app.html`, fuera del `router-outlet`.
 */
@Component({
  selector: 'app-panel-mensajes',
  imports: [
    ReactiveFormsModule,
    CdkTrapFocus,
    MatButton,
    MatIconButton,
    MatFormField,
    MatIcon,
    MatInput,
    MatProgressBar,
    MatProgressSpinner,
    Aviso,
    MuroMensajes,
  ],
  templateUrl: './panel-mensajes.html',
  styleUrl: './panel-mensajes.scss',
  host: { '(document:keydown.escape)': 'cerrar()' },
})
export class PanelMensajes implements OnDestroy {
  private readonly sesion = inject(SesionService);
  private readonly api = inject(MensajesApiService);
  private readonly contador = inject(ContadorMensajesService);
  protected readonly panel = inject(PanelMensajesService);
  private readonly injector = inject(Injector);
  /** Con el panel abierto el fondo no se desplaza y, al cerrar, queda donde estaba. */
  private readonly bloqueo = inject(ScrollStrategyOptions).block();

  protected readonly maximo = MENSAJE_MAX_CARACTERES;
  protected readonly textoEspera = MENSAJE_ESPERA_RESPUESTA;

  protected readonly visible = computed(
    () => this.panel.abierto() && this.sesion.rol() === 'CLIENTE' && !this.sesion.pendiente(),
  );

  protected readonly texto = new FormControl('', {
    nonNullable: true,
    validators: [validarLargo],
  });

  private readonly mensajes = signal<MensajeMuro[]>([]);
  private readonly pendientes = signal(0);
  /** Respuestas que no estaban vistas al abrir el panel: siguen con «Nueva» mientras esté abierto. */
  private readonly nuevas = signal<ReadonlySet<string>>(new Set());

  protected readonly cargando = signal(false);
  protected readonly enviando = signal(false);
  protected readonly actualizando = signal(false);
  /** Error de red o del servidor al cargar o enviar, con su «Reintentar». */
  protected readonly fallo = signal<{ origen: 'carga' | 'envio'; mensaje: string } | null>(null);
  protected readonly enviado = signal(false);
  protected readonly largo = signal(0);

  protected readonly muro = computed(() =>
    this.mensajes().map((m) =>
      m.respuesta && this.nuevas().has(m.respuesta.id)
        ? { ...m, respuesta: { ...m.respuesta, nueva: true } }
        : m,
    ),
  );
  protected readonly limite = computed(() => this.pendientes() >= MENSAJES_PENDIENTES_MAX);
  protected readonly ocupado = computed(
    () => this.cargando() || this.enviando() || this.actualizando(),
  );

  private readonly cuerpo = viewChild<ElementRef<HTMLElement>>('cuerpo');
  private readonly campo = viewChild<ElementRef<HTMLTextAreaElement>>('campo');

  constructor() {
    this.texto.valueChanges.subscribe((valor) => {
      this.largo.set(longitudMensaje(valor));
      this.enviado.set(false);
      if (this.texto.hasError('largo')) {
        // El exceso de longitud se muestra en vivo (`HU28-V4`).
        this.texto.markAsTouched();
      }
    });
    // Al abrir: se lee el muro (marca las respuestas como vistas) y el contador queda en 0.
    effect(() => {
      const visible = this.visible();
      untracked(() => (visible ? this.bloqueo.enable() : this.bloqueo.disable()));
      if (visible) {
        untracked(() => {
          this.nuevas.set(new Set());
          this.enviado.set(false);
          this.fallo.set(null);
          void this.cargar('apertura');
        });
      }
    });
  }

  ngOnDestroy(): void {
    this.bloqueo.disable();
  }

  /** Mensaje de error del campo (vacío, largo o del servidor), o null. */
  protected errorCampo(): string | null {
    const errores = this.texto.errors;
    if (errores === null || !this.texto.touched) {
      return null;
    }
    if (errores['servidor']) {
      return String(errores['servidor']);
    }
    return errores['largo'] ? MENSAJE_ERROR_LARGO : MENSAJE_ERROR_VACIO;
  }

  protected cerrar(): void {
    if (!this.panel.abierto()) {
      return;
    }
    const origen = this.panel.origen;
    this.panel.cerrar();
    // El foco vuelve a la burbuja; si se llegó por `/mensajes`, al título de la página.
    afterNextRender(
      () => {
        if (origen?.isConnected) {
          origen.focus();
        } else {
          const destino =
            document.querySelector<HTMLElement>('main h1') ??
            document.querySelector<HTMLElement>('main');
          destino?.setAttribute('tabindex', '-1');
          destino?.focus();
        }
      },
      { injector: this.injector },
    );
  }

  /** «Actualizar»: vuelve a leer el muro (también marca como vistas las respuestas nuevas). */
  protected async actualizar(): Promise<void> {
    await this.cargar('actualizar');
  }

  private async cargar(modo: 'apertura' | 'actualizar'): Promise<void> {
    if (modo === 'apertura') {
      this.cargando.set(true);
    } else {
      this.actualizando.set(true);
    }
    this.fallo.set(null);
    try {
      const muro = await this.api.apertura();
      const nuevas = new Set(this.nuevas());
      for (const m of muro.mensajes) {
        if (m.respuesta?.nueva) {
          nuevas.add(m.respuesta.id);
        }
      }
      this.nuevas.set(nuevas);
      this.mensajes.set(muro.mensajes);
      this.pendientes.set(muro.pendientes);
      this.contador.fijar(0);
      this.bajar();
    } catch (err) {
      this.fallo.set({ origen: 'carga', mensaje: mensajeDeError(err) });
    } finally {
      this.cargando.set(false);
      this.actualizando.set(false);
    }
  }

  protected async enviar(): Promise<void> {
    if (this.ocupado()) {
      return;
    }
    const error = errorDeMensaje(this.texto.value);
    if (error !== null) {
      this.texto.setErrors(error === MENSAJE_ERROR_LARGO ? { largo: true } : { vacio: true });
      this.texto.markAsTouched();
      this.campo()?.nativeElement.focus();
      return;
    }
    if (this.limite()) {
      return;
    }
    this.enviando.set(true);
    this.fallo.set(null);
    this.enviado.set(false);
    try {
      const mensaje = await this.api.enviar(this.texto.value);
      this.mensajes.update((lista) => [...lista, mensaje]);
      this.pendientes.update((n) => n + 1);
      this.texto.reset('');
      this.enviado.set(true);
      this.bajar();
    } catch (err) {
      const codigo = codigoDeError(err);
      if (codigo === CODIGO_LIMITE) {
        // Otro envío ocupó el último lugar: mismo estado que con 3 pendientes.
        this.pendientes.set(MENSAJES_PENDIENTES_MAX);
        // El muro puede estar atrasado (los mensajes entraron por otra vía): se relee y se conserva el texto.
        void this.cargar('actualizar');
      } else if (codigo === 'VALIDACION') {
        this.texto.setErrors({ servidor: mensajeDeError(err) });
        this.texto.markAsTouched();
      } else {
        this.fallo.set({ origen: 'envio', mensaje: mensajeDeError(err) });
      }
    } finally {
      this.enviando.set(false);
    }
  }

  protected reintentar(): void {
    const origen = this.fallo()?.origen;
    this.fallo.set(null);
    void (origen === 'envio' ? this.enviar() : this.cargar('apertura'));
  }

  /** El muro baja hasta el final (lo más reciente). */
  private bajar(): void {
    afterNextRender(
      () => {
        const cuerpo = this.cuerpo()?.nativeElement;
        if (cuerpo) {
          cuerpo.scrollTop = cuerpo.scrollHeight;
        }
      },
      { injector: this.injector },
    );
  }
}
