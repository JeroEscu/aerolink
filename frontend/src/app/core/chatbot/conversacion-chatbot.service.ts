import { HttpErrorResponse } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { codigoDeError } from '../errores/error-api';
import { PanelMensajesService } from '../mensajes/panel-mensajes.service';
import {
  BotonChatbot,
  BusquedaChatbot,
  ContenidoBot,
  ContextoBusqueda,
  MensajeConversacion,
  PeticionChatbot,
} from '../modelos/chatbot';
import { SesionService } from '../sesion/sesion.service';
import { ChatbotApiService } from './chatbot-api.service';
import {
  CHATBOT_ERROR_LIMITE,
  CHATBOT_ERROR_RED,
  CHATBOT_PREGUNTA_MENU,
  CHATBOT_SALUDO,
  CODIGO_DEMASIADAS_SOLICITUDES,
  errorDeChatbot,
} from './constantes-chatbot';

/** Fallo que el panel muestra en línea: el límite por IP (sin reintento) o la red (con «Reintentar»). */
export interface ErrorConversacion {
  tipo: 'limite' | 'red';
  mensaje: string;
}

interface Envio {
  peticion: PeticionChatbot;
  idUsuario: number;
  /** Texto que vuelve al campo si el servidor responde 429 (solo cuando el usuario lo escribió). */
  restaurar: string | null;
}

function esLimite(err: unknown): boolean {
  return (
    (err instanceof HttpErrorResponse && err.status === 429) ||
    codigoDeError(err) === CODIGO_DEMASIADAS_SOLICITUDES
  );
}

const contenidoDeTexto = (texto: string, ...acciones: ContenidoBot['acciones']): ContenidoBot => ({
  bloques: [{ tipo: 'PARRAFO', partes: [{ texto }] }],
  acciones,
  vuelos: [],
});

/**
 * Conversación del asistente (HU-26, CB4): vive solo en memoria, sobrevive a la navegación y se
 * pierde al recargar o al cambiar la sesión (8.8). Cada mensaje se responde por sí solo: el paso de
 * la búsqueda guiada se guarda aquí y viaja en cada petición. El saludo y «Volver al menú» no llaman
 * a la API. Solo hay un panel abierto a la vez: el de mensajes y este se cierran entre sí.
 */
@Injectable({ providedIn: 'root' })
export class ConversacionChatbotService {
  private readonly api = inject(ChatbotApiService);
  private readonly sesion = inject(SesionService);
  private readonly panelMensajes = inject(PanelMensajesService);

  readonly abierto = signal(false);
  readonly mensajes = signal<MensajeConversacion[]>([]);
  /** Paso de la búsqueda en curso (`null` = fuera de la búsqueda). */
  readonly busqueda = signal<BusquedaChatbot | null>(null);
  readonly enviando = signal(false);
  readonly error = signal<ErrorConversacion | null>(null);

  /** Elemento que abrió el panel y recibe el foco al cerrarlo (la burbuja). */
  origen: HTMLElement | null = null;

  private siguienteId = 1;
  /** Sube con cada reinicio: una respuesta que llega después del reinicio se descarta. */
  private generacion = 0;
  private fallido: Envio | null = null;
  private idUsuarioPrevio: string | null | undefined = undefined;

  private readonly idUsuario = computed(() => this.sesion.usuario()?.id ?? null);

  constructor() {
    // Al iniciar, cerrar sesión o pasar a otra cuenta, la conversación empieza de nuevo (8.8).
    effect(() => {
      const id = this.idUsuario();
      untracked(() => {
        if (this.idUsuarioPrevio !== undefined && this.idUsuarioPrevio !== id) {
          this.reiniciar();
        }
        this.idUsuarioPrevio = id;
      });
    });
    // Si se abre el panel de mensajes, este se cierra sin perder la conversación.
    effect(() => {
      if (this.panelMensajes.abierto()) {
        untracked(() => this.abierto.set(false));
      }
    });
  }

  abrir(origen: HTMLElement | null = null): void {
    this.panelMensajes.cerrar();
    this.origen = origen;
    if (this.mensajes().length === 0) {
      this.saludar();
    }
    this.abierto.set(true);
  }

  cerrar(): void {
    this.abierto.set(false);
  }

  /** «Volver al menú»: sin llamar a la API; la búsqueda en curso, si la hay, se abandona. */
  volverAlMenu(): void {
    this.busqueda.set(null);
    this.agregarBot(contenidoDeTexto(CHATBOT_PREGUNTA_MENU, { tipo: 'MENU' }));
  }

  enviarBoton(boton: BotonChatbot, etiqueta: string): Promise<string | null> {
    return this.enviar({ boton }, etiqueta, null);
  }

  /** «Buscar otros vuelos» (tras no encontrar resultados): reinicia la búsqueda guiada. */
  buscarDeNuevo(): Promise<string | null> {
    return this.enviarBoton('BUSCAR_VUELOS', 'Buscar otros vuelos');
  }

  omitirFecha(): Promise<string | null> {
    return this.enviar({ omitirFecha: true }, 'Omitir fecha', null);
  }

  /**
   * Envía un texto libre (o el nombre de una ciudad sugerida). Devuelve el texto que debe volver al
   * campo si el servidor respondió 429, o `null`. Un texto vacío o de más de 300 no se envía.
   */
  enviarTexto(texto: string): Promise<string | null> {
    const limpio = texto.trim();
    if (errorDeChatbot(limpio) !== null) {
      return Promise.resolve(null);
    }
    return this.enviar({ texto: limpio }, limpio, limpio);
  }

  /** «Reintentar» tras un error de red: reenvía la misma petición sin repetir el mensaje del usuario. */
  async reintentar(): Promise<void> {
    const envio = this.fallido;
    if (envio === null || this.enviando()) {
      return;
    }
    await this.ejecutar(envio);
  }

  private reiniciar(): void {
    this.generacion++;
    this.mensajes.set([]);
    this.busqueda.set(null);
    this.enviando.set(false);
    this.error.set(null);
    this.fallido = null;
    this.abierto.set(false);
  }

  private saludar(): void {
    this.agregarBot(contenidoDeTexto(CHATBOT_SALUDO));
    this.agregarBot(contenidoDeTexto(CHATBOT_PREGUNTA_MENU, { tipo: 'MENU' }));
  }

  private agregarBot(contenido: ContenidoBot): void {
    this.mensajes.update((lista) => [
      ...lista,
      { id: this.siguienteId++, autor: 'bot', ...contenido },
    ]);
  }

  /** Contexto de la búsqueda como lo pide el backend: las ciudades, por su UUID. */
  private contexto(): ContextoBusqueda | undefined {
    const actual = this.busqueda();
    if (actual === null) {
      return undefined;
    }
    const contexto: ContextoBusqueda = { paso: actual.paso };
    if (actual.origen) {
      contexto.origen = actual.origen.id;
    }
    if (actual.destino) {
      contexto.destino = actual.destino.id;
    }
    return contexto;
  }

  private async enviar(
    peticion: PeticionChatbot,
    textoUsuario: string,
    restaurar: string | null,
  ): Promise<string | null> {
    if (this.enviando()) {
      return null;
    }
    const idUsuario = this.siguienteId++;
    this.mensajes.update((lista) => [
      ...lista,
      { id: idUsuario, autor: 'usuario', texto: textoUsuario },
    ]);
    const contexto = this.contexto();
    return this.ejecutar({
      peticion: contexto ? { ...peticion, busqueda: contexto } : peticion,
      idUsuario,
      restaurar,
    });
  }

  private async ejecutar(envio: Envio): Promise<string | null> {
    const generacion = this.generacion;
    this.enviando.set(true);
    this.error.set(null);
    this.fallido = null;
    try {
      const respuesta = await this.api.enviar(envio.peticion);
      if (generacion !== this.generacion) {
        return null;
      }
      this.busqueda.set(respuesta.busqueda);
      this.agregarBot({
        bloques: respuesta.bloques,
        acciones: respuesta.acciones,
        vuelos: respuesta.vuelos,
      });
      return null;
    } catch (err) {
      if (generacion !== this.generacion) {
        return null;
      }
      if (esLimite(err)) {
        // El mensaje del usuario se quita de la conversación y su texto vuelve al campo.
        this.mensajes.update((lista) => lista.filter((m) => m.id !== envio.idUsuario));
        this.error.set({ tipo: 'limite', mensaje: CHATBOT_ERROR_LIMITE });
        return envio.restaurar;
      }
      this.fallido = envio;
      this.error.set({ tipo: 'red', mensaje: CHATBOT_ERROR_RED });
      return null;
    } finally {
      if (generacion === this.generacion) {
        this.enviando.set(false);
      }
    }
  }
}
