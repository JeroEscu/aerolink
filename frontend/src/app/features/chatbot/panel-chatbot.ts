import { CdkTrapFocus } from '@angular/cdk/a11y';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ScrollStrategyOptions } from '@angular/cdk/overlay';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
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
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { Aviso } from '../../compartido/aviso/aviso';
import { EspacioBurbujasService } from '../../core/burbujas/espacio-burbujas.service';
import {
  CHATBOT_ERROR_LARGO,
  CHATBOT_MAX_CARACTERES,
  errorDeChatbot,
  longitudChatbot,
  OpcionMenu,
} from '../../core/chatbot/constantes-chatbot';
import { ConversacionChatbotService } from '../../core/chatbot/conversacion-chatbot.service';
import { parametrosVerTodos } from '../../core/chatbot/criterios-ver-todos';
import { DESTINOS_ENLACE } from '../../core/chatbot/destinos-enlace';
import { sugerenciasDePaso } from '../../core/chatbot/sugerencias-ciudad';
import {
  BloqueChatbot,
  CriteriosVerTodos,
  DestinoEnlace,
  MensajeConversacion,
} from '../../core/modelos/chatbot';
import { Ciudad } from '../../core/modelos/vuelo';
import { RUTA_BUSCAR_VUELOS, rutaFichaVuelo } from '../../core/rutas';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';
import { RespuestaChatbot } from './respuesta-chatbot';

const PLACEHOLDER = 'Escribe tu pregunta o elige una opción';
const PLACEHOLDER_FECHA = 'Escribe la fecha, por ejemplo 12/12/2026';

function textoDeBloques(bloques: BloqueChatbot[]): string {
  return bloques
    .map((b) =>
      b.tipo === 'PARRAFO'
        ? b.partes.map((p) => p.texto).join('')
        : [b.titulo ?? '', ...b.elementos.map((e) => e.map((p) => p.texto).join(''))].join('. '),
    )
    .join(' ');
}

/**
 * Panel del asistente (HU-26): flotante a la izquierda de las burbujas en escritorio (no modal) y
 * pantalla completa con velo y foco atrapado en móvil. Se monta en `app.html`, fuera del
 * `router-outlet`, así la conversación sigue al navegar (CB4).
 */
@Component({
  selector: 'app-panel-chatbot',
  imports: [
    ReactiveFormsModule,
    CdkTrapFocus,
    MatButton,
    MatIconButton,
    MatIcon,
    Aviso,
    RespuestaChatbot,
  ],
  templateUrl: './panel-chatbot.html',
  styleUrl: './panel-chatbot.scss',
  host: {
    '(document:keydown.escape)': 'alEscape()',
    '[style.--alto-accion-fija.px]': 'espacio.altoAccionFija()',
  },
})
export class PanelChatbot implements OnDestroy {
  protected readonly chatbot = inject(ConversacionChatbotService);
  protected readonly espacio = inject(EspacioBurbujasService);
  private readonly router = inject(Router);
  private readonly vuelosApi = inject(VuelosApiService);
  private readonly injector = inject(Injector);
  /** Con el panel de pantalla completa el fondo no se desplaza y, al cerrar, queda donde estaba. */
  private readonly bloqueo = inject(ScrollStrategyOptions).block();

  protected readonly maximo = CHATBOT_MAX_CARACTERES;
  protected readonly errorLargo = CHATBOT_ERROR_LARGO;

  protected readonly movil = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 599.98px)')
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  protected readonly texto = new FormControl('', { nonNullable: true });
  private readonly valor = toSignal(this.texto.valueChanges, { initialValue: '' });

  protected readonly largo = computed(() => longitudChatbot(this.valor()));
  protected readonly excede = computed(() => this.largo() > CHATBOT_MAX_CARACTERES);
  protected readonly puedeEnviar = computed(
    () => !this.chatbot.enviando() && errorDeChatbot(this.valor()) === null,
  );

  private readonly ciudades = signal<Ciudad[]>([]);
  protected readonly paso = computed(() => this.chatbot.busqueda()?.paso ?? null);
  protected readonly enPasoDeCiudad = computed(
    () => this.paso() === 'ORIGEN' || this.paso() === 'DESTINO',
  );
  protected readonly sugerencias = computed(() => {
    const busqueda = this.chatbot.busqueda();
    if (busqueda?.paso !== 'ORIGEN' && busqueda?.paso !== 'DESTINO') {
      return [];
    }
    return sugerenciasDePaso(
      this.valor(),
      this.ciudades(),
      busqueda.paso === 'DESTINO' ? busqueda.origen?.id : undefined,
    );
  });
  protected readonly placeholder = computed(() =>
    this.paso() === 'FECHA' ? PLACEHOLDER_FECHA : PLACEHOLDER,
  );

  /** Lo que lee el lector de pantalla: solo el último mensaje del asistente. */
  protected readonly anuncio = computed(() => {
    const ultimo = [...this.chatbot.mensajes()].reverse().find((m) => m.autor === 'bot');
    if (ultimo?.autor !== 'bot') {
      return '';
    }
    const vuelos = ultimo.vuelos.length > 0 ? ` ${ultimo.vuelos.length} vuelos encontrados.` : '';
    return textoDeBloques(ultimo.bloques) + vuelos;
  });

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly cuerpo = viewChild<ElementRef<HTMLElement>>('cuerpo');
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');
  private readonly campo = viewChild<ElementRef<HTMLTextAreaElement>>('campo');

  constructor() {
    // Al abrir, el foco va al título; en pantalla completa el fondo no se desplaza.
    effect(() => {
      const abierto = this.chatbot.abierto();
      const bloquear = abierto && this.movil();
      untracked(() => {
        if (bloquear) {
          this.bloqueo.enable();
        } else {
          this.bloqueo.disable();
        }
      });
      if (abierto) {
        untracked(() => {
          afterNextRender(() => this.titulo()?.nativeElement.focus(), { injector: this.injector });
          // Con solo el saludo se ve desde arriba; una conversación en curso abre en lo último.
          if (this.chatbot.mensajes().length > 2) {
            this.bajar();
          }
        });
      }
    });
    // Las ciudades se leen una vez, al llegar a un paso que las sugiere.
    effect(() => {
      if (this.enPasoDeCiudad() && untracked(this.ciudades).length === 0) {
        this.vuelosApi
          .ciudades()
          .then((lista) => this.ciudades.set(lista))
          .catch(() => undefined);
      }
    });
    // Con cada mensaje nuevo (o el «Escribiendo…») la conversación baja hasta el final.
    let primera = true;
    effect(() => {
      this.chatbot.mensajes();
      this.chatbot.enviando();
      this.chatbot.error();
      this.sugerencias();
      untracked(() => {
        if (!primera) {
          this.bajar();
        }
        primera = false;
      });
    });
    // En pantalla completa, navegar cierra el panel (la conversación se conserva).
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        if (this.movil() && this.chatbot.abierto()) {
          this.chatbot.cerrar();
        }
      });
  }

  ngOnDestroy(): void {
    this.bloqueo.disable();
  }

  protected idMensaje(_indice: number, mensaje: MensajeConversacion): number {
    return mensaje.id;
  }

  /** Esc cierra siempre en pantalla completa y, en escritorio, solo con el foco dentro del panel. */
  protected alEscape(): void {
    if (!this.chatbot.abierto()) {
      return;
    }
    const panel = this.panel()?.nativeElement;
    if (this.movil() || (panel && panel.contains(document.activeElement))) {
      this.cerrar();
    }
  }

  protected cerrar(): void {
    if (!this.chatbot.abierto()) {
      return;
    }
    const origen = this.chatbot.origen;
    this.chatbot.cerrar();
    // El foco vuelve a la burbuja.
    afterNextRender(
      () => {
        if (origen?.isConnected) {
          origen.focus();
        }
      },
      { injector: this.injector },
    );
  }

  protected alTeclear(evento: Event): void {
    const e = evento as KeyboardEvent;
    if (e.shiftKey || e.isComposing) {
      return;
    }
    e.preventDefault();
    void this.enviar();
  }

  protected async enviar(): Promise<void> {
    if (!this.puedeEnviar()) {
      return;
    }
    const valor = this.texto.value;
    this.texto.setValue('');
    await this.recuperar(this.chatbot.enviarTexto(valor));
  }

  protected elegirSugerencia(nombre: string): void {
    this.texto.setValue('');
    void this.recuperar(this.chatbot.enviarTexto(nombre));
    this.campo()?.nativeElement.focus();
  }

  protected elegirOpcion(opcion: OpcionMenu): void {
    void this.recuperar(this.chatbot.enviarBoton(opcion.boton, opcion.texto));
  }

  protected omitirFecha(): void {
    void this.recuperar(this.chatbot.omitirFecha());
  }

  protected buscarDeNuevo(): void {
    void this.recuperar(this.chatbot.buscarDeNuevo());
  }

  protected reintentar(): void {
    void this.chatbot.reintentar();
  }

  /** Si el servidor respondió 429, el texto vuelve al campo (si el usuario no escribió otra cosa). */
  private async recuperar(envio: Promise<string | null>): Promise<void> {
    const devuelto = await envio;
    if (devuelto !== null && this.texto.value === '') {
      this.texto.setValue(devuelto);
    }
  }

  /** «Ir a …»: en pantalla completa se cierra el panel antes de navegar; en escritorio sigue abierto. */
  protected abrirEnlace(destino: DestinoEnlace): void {
    const datos = DESTINOS_ENLACE[destino];
    if (this.movil()) {
      this.chatbot.cerrar();
    }
    void this.router.navigate([datos.ruta], { queryParams: datos.consulta });
  }

  /** «Ver todos en Buscar vuelos»: abre `/vuelos` con los criterios de la consulta. */
  protected verTodos(criterios: CriteriosVerTodos): void {
    if (this.movil()) {
      this.chatbot.cerrar();
    }
    void this.router.navigate([RUTA_BUSCAR_VUELOS], { queryParams: parametrosVerTodos(criterios) });
  }

  /** «Ver vuelo»: abre la ficha y, al volver, regresa a la pantalla desde la que se abrió. */
  protected verVuelo(codigo: number): void {
    const volverA = this.router.url;
    if (this.movil()) {
      this.chatbot.cerrar();
    }
    void this.router.navigateByUrl(rutaFichaVuelo(codigo), { state: { volverA } });
  }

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
