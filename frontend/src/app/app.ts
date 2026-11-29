import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { SesionService } from './core/sesion/sesion.service';
import { RevalidacionSesionService } from './core/sesion/revalidacion-sesion.service';
import { InactividadService } from './core/sesion/inactividad.service';
import { BarraInferior } from './layout/barra-inferior/barra-inferior';
import { BarraSuperior } from './layout/barra-superior/barra-superior';
import { BurbujaChatbot } from './layout/burbujas/burbuja-chatbot';
import { BurbujaMensajes } from './layout/burbujas/burbuja-mensajes';
import { Burbujas } from './layout/burbujas/burbujas';
import { PanelChatbot } from './features/chatbot/panel-chatbot';
import { PanelMensajes } from './features/mensajes/panel-mensajes';
import { ConversacionChatbotService } from './core/chatbot/conversacion-chatbot.service';
import { PanelMensajesService } from './core/mensajes/panel-mensajes.service';

/** La ruta activa más profunda (la que se ve en pantalla). */
function hojaDe(ruta: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
  let actual = ruta;
  while (actual.firstChild) {
    actual = actual.firstChild;
  }
  return actual;
}

@Component({
  imports: [
    RouterOutlet,
    BarraSuperior,
    BarraInferior,
    Burbujas,
    BurbujaMensajes,
    BurbujaChatbot,
    PanelChatbot,
    PanelMensajes,
  ],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {
  private readonly router = inject(Router);
  // El panel se carga la primera vez que se abre (no entra en el paquete inicial).
  protected readonly panelMensajes = inject(PanelMensajesService);
  // Igual: el panel del asistente se carga la primera vez que se abre.
  protected readonly chatbot = inject(ConversacionChatbotService);
  // Arranca el vigilante de inactividad: solo actúa mientras haya sesión.
  protected readonly inactividad = inject(InactividadService);
  // Arranca la revalidación: al cambiar de ruta y al volver a la pestaña se confirma que la cuenta sigue disponible.
  protected readonly revalidacion = inject(RevalidacionSesionService);
  private readonly sesion = inject(SesionService);

  /** Solo el cliente descarga la burbuja de mensajes (va en un bloque diferido). */
  protected readonly esCliente = computed(() => this.sesion.rol() === 'CLIENTE');

  /** Las pantallas de acceso llevan `data: { sinBarra: true }` y no muestran la barra superior. */
  protected readonly sinBarra = toSignal(
    this.router.events.pipe(
      filter((evento) => evento instanceof NavigationEnd),
      map(() => hojaDe(this.router.routerState.snapshot.root).data['sinBarra'] === true),
    ),
    { initialValue: false },
  );
}
