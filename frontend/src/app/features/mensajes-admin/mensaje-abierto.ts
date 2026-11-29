import { Location } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import {
  DatosDialogoConfirmacion,
  DialogoConfirmacion,
} from '../../compartido/dialogo-confirmacion/dialogo-confirmacion';
import { codigoDeError, mensajeDeError } from '../../core/errores/error-api';
import {
  errorDeRespuesta,
  longitudMensaje,
  MENSAJE_MAX_CARACTERES,
  RESPUESTA_ERROR_LARGA,
  RESPUESTA_ERROR_VACIA,
} from '../../core/mensajes/constantes-mensajes';
import { ContadorPendientesService } from '../../core/mensajes/contador-pendientes.service';
import { MensajesAdminApiService } from '../../core/mensajes/mensajes-admin-api.service';
import { MensajeAbierto, MensajeMuro } from '../../core/modelos/mensaje';
import { RUTA_MENSAJES_ADMIN } from '../../core/rutas';
import { UrlTree } from '@angular/router';
import { MuroMensajes } from '../mensajes/muro-mensajes';

const BASE = 'http://aerolink.invalid';

/** Error en vivo: solo el exceso de longitud. El vacío se marca al intentar enviar. */
function validarLargo(control: { value: string }): ValidationErrors | null {
  return longitudMensaje(control.value.trim()) > MENSAJE_MAX_CARACTERES ? { largo: true } : null;
}

/**
 * Mensaje abierto (HU-29, `HU29-V3` a `V6`): el muro completo del cliente como contexto, con el
 * mensaje elegido resaltado, y la caja «Tu respuesta» si está PENDIENTE (abrirlo no lo reserva).
 * El primero que responde gana: un 409 conserva el texto escrito y deshabilita «Enviar respuesta».
 */
@Component({
  selector: 'app-mensaje-abierto',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatFormField,
    MatIcon,
    MatInput,
    MatProgressBar,
    MatProgressSpinner,
    Aviso,
    MuroMensajes,
  ],
  templateUrl: './mensaje-abierto.html',
  styleUrl: './mensaje-abierto.scss',
})
export class MensajeAbiertoPagina {
  private readonly api = inject(MensajesAdminApiService);
  private readonly pendientes = inject(ContadorPendientesService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly dialogo = inject(MatDialog);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');
  private readonly campo = viewChild<ElementRef<HTMLTextAreaElement>>('campo');

  protected readonly maximo = MENSAJE_MAX_CARACTERES;

  /** Bandeja a la que vuelve (con su pestaña y página), si se llegó desde ella (clarificación 9.1). */
  protected readonly volverA = this.router.parseUrl(
    this.destinoVolver((inject(Location).getState() as { volverA?: unknown } | null)?.volverA),
  );

  protected readonly id = signal('');
  protected readonly datos = signal<MensajeAbierto | null>(null);
  protected readonly cargando = signal(true);
  /** 404: el mensaje no existe (id inválido, inexistente o de una respuesta). */
  protected readonly noExiste = signal(false);
  protected readonly errorCarga = signal<string | null>(null);

  /** La caja se decide al abrir: un mensaje que ya estaba respondido es solo lectura. */
  protected readonly conCaja = signal(false);
  protected readonly enviando = signal(false);
  protected readonly enviada = signal(false);
  /** 409: alguien respondió primero; el texto se conserva y «Enviar respuesta» queda inactivo. */
  protected readonly yaRespondido = signal<string | null>(null);
  protected readonly errorEnvio = signal<string | null>(null);
  protected readonly marcando = signal(false);
  protected readonly marcada = signal(false);
  protected readonly largo = signal(0);

  protected readonly texto = new FormControl('', { nonNullable: true, validators: [validarLargo] });

  protected readonly muro = computed(() => this.datos()?.muro ?? []);
  private readonly exceso = signal(false);
  /** «Enviar respuesta» queda inactivo mientras envía, tras un 409 o con más de 1000 caracteres. */
  protected readonly inactivo = computed(
    () => this.enviando() || this.marcando() || this.yaRespondido() !== null || this.exceso(),
  );
  /** «Marcar como respondido» queda inactivo mientras se envía o marca y tras un 409. */
  protected readonly marcarInactivo = computed(
    () => this.enviando() || this.marcando() || this.yaRespondido() !== null,
  );

  /** Cada mensaje del muro (menos el abierto) lleva a su propio mensaje abierto. */
  protected readonly enlaceDe = (id: string): UrlTree =>
    this.router.createUrlTree([RUTA_MENSAJES_ADMIN, id]);
  protected readonly estadoEnlace = { volverA: this.volverA.toString() };

  private solicitud = 0;

  constructor() {
    this.texto.valueChanges.subscribe((valor) => {
      this.largo.set(longitudMensaje(valor));
      this.errorEnvio.set(null);
      this.exceso.set(this.texto.hasError('largo'));
      if (this.texto.hasError('largo')) {
        this.texto.markAsTouched();
      }
    });
    this.ruta.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.id.set(params.get('id') ?? '');
      this.reiniciar();
      void this.cargar().then(() =>
        afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector }),
      );
    });
  }

  /** Al cambiar de mensaje se descarta todo lo del anterior. */
  private reiniciar(): void {
    this.texto.reset('');
    this.enviada.set(false);
    this.marcada.set(false);
    this.yaRespondido.set(null);
    this.errorEnvio.set(null);
    this.conCaja.set(false);
    this.exceso.set(false);
    this.largo.set(0);
  }

  /** Solo se acepta la bandeja (`/admin/mensajes` con su consulta): nada de URL externas. */
  private destinoVolver(volverA: unknown): string {
    if (typeof volverA === 'string' && volverA.startsWith('/')) {
      try {
        const url = new URL(volverA, BASE);
        if (url.origin === BASE && url.pathname === RUTA_MENSAJES_ADMIN) {
          return `${url.pathname}${url.search}`;
        }
      } catch {
        // URL mal formada: se usa la bandeja sin filtro.
      }
    }
    return RUTA_MENSAJES_ADMIN;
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
    return errores['largo'] ? RESPUESTA_ERROR_LARGA : RESPUESTA_ERROR_VACIA;
  }

  protected async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    this.cargando.set(true);
    this.noExiste.set(false);
    this.errorCarga.set(null);
    try {
      const datos = await this.api.abrir(this.id());
      if (solicitud === this.solicitud) {
        this.datos.set(datos);
        this.conCaja.set(datos.mensaje.estado === 'PENDIENTE');
      }
    } catch (err) {
      if (solicitud === this.solicitud) {
        this.datos.set(null);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.noExiste.set(true);
        } else {
          this.errorCarga.set(mensajeDeError(err));
        }
      }
    } finally {
      if (solicitud === this.solicitud) {
        this.cargando.set(false);
      }
    }
  }

  protected async enviar(): Promise<void> {
    if (this.enviando() || this.yaRespondido() !== null) {
      return;
    }
    const error = errorDeRespuesta(this.texto.value);
    if (error !== null) {
      this.texto.setErrors(error === RESPUESTA_ERROR_LARGA ? { largo: true } : { vacio: true });
      this.texto.markAsTouched();
      this.campo()?.nativeElement.focus();
      return;
    }
    this.enviando.set(true);
    this.errorEnvio.set(null);
    const idEnviado = this.id();
    try {
      const respondido = await this.api.responder(idEnviado, this.texto.value);
      if (idEnviado !== this.id()) {
        // Se cambió de mensaje mientras llegaba la respuesta: no se pinta en el nuevo.
        return;
      }
      this.reemplazarEnMuro(respondido);
      this.conCaja.set(false);
      this.enviada.set(true);
      void this.pendientes.refrescar();
      // La caja desaparece: el foco pasa al título para no perderse.
      afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
    } catch (err) {
      if (idEnviado !== this.id()) {
        return;
      }
      const codigo = codigoDeError(err);
      if (err instanceof HttpErrorResponse && err.status === 409) {
        // Gana el primero: se conserva el texto y se lee de nuevo el muro para ver su respuesta.
        this.yaRespondido.set(mensajeDeError(err));
        void this.pendientes.refrescar();
        void this.actualizarMuro();
      } else if (codigo === 'VALIDACION') {
        this.texto.setErrors({ servidor: mensajeDeError(err) });
        this.texto.markAsTouched();
      } else {
        this.errorEnvio.set(mensajeDeError(err));
      }
    } finally {
      this.enviando.set(false);
    }
  }

  /** «Marcar como respondido»: pide confirmación y marca sin escribir respuesta. */
  protected async marcar(): Promise<void> {
    if (this.marcarInactivo()) {
      return;
    }
    const confirmado = await new Promise<boolean | undefined>((resolver) => {
      this.dialogo
        .open<DialogoConfirmacion, DatosDialogoConfirmacion, boolean>(DialogoConfirmacion, {
          data: {
            titulo: 'Marcar como respondido',
            mensaje: '¿Marcar este mensaje como respondido sin escribir respuesta?',
            accion: 'Marcar',
          },
          width: '480px',
          maxWidth: '95vw',
          restoreFocus: true,
        })
        .afterClosed()
        .subscribe(resolver);
    });
    if (confirmado !== true) {
      return;
    }
    this.marcando.set(true);
    this.errorEnvio.set(null);
    const idMarcado = this.id();
    try {
      const marcado = await this.api.marcar(idMarcado);
      if (idMarcado !== this.id()) {
        return;
      }
      this.reemplazarEnMuro(marcado);
      this.texto.reset('');
      this.conCaja.set(false);
      this.marcada.set(true);
      void this.pendientes.refrescar();
      afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
    } catch (err) {
      if (idMarcado !== this.id()) {
        return;
      }
      if (err instanceof HttpErrorResponse && err.status === 409) {
        this.yaRespondido.set(mensajeDeError(err));
        void this.pendientes.refrescar();
        void this.actualizarMuro();
      } else {
        this.errorEnvio.set(mensajeDeError(err));
      }
    } finally {
      this.marcando.set(false);
    }
  }

  /** Vuelve a leer el muro sin tocar la caja ni el aviso (tras un 409). */
  private async actualizarMuro(): Promise<void> {
    try {
      const datos = await this.api.abrir(this.id());
      this.datos.set(datos);
    } catch {
      // Sin respuesta se deja el muro como estaba: el aviso del 409 ya explica lo que pasó.
    }
  }

  private reemplazarEnMuro(respondido: MensajeMuro): void {
    this.datos.update((d) =>
      d === null
        ? d
        : {
            ...d,
            mensaje: respondido,
            muro: d.muro.map((m) => (m.id === respondido.id ? respondido : m)),
          },
    );
  }
}
