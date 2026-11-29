import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatFabButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { ConversacionChatbotService } from '../../core/chatbot/conversacion-chatbot.service';
import { SesionService } from '../../core/sesion/sesion.service';

/** Páginas del administrador: `/admin`, `/admin/...`. No incluye `/administradores`. */
const RUTA_ADMIN = /^\/admin(?:[/?#]|$)/;

/**
 * Burbuja del asistente (HU-26, `AP4-V2`): la ven el visitante y el cliente en todas las páginas
 * (también las de acceso sin barra) menos `/admin/...`; el administrador y root nunca. Abre el
 * panel sin cambiar la URL. Va debajo de la de mensajes.
 */
@Component({
  selector: 'app-burbuja-chatbot',
  imports: [MatFabButton, MatIcon],
  templateUrl: './burbuja-chatbot.html',
  styleUrl: './burbuja-chatbot.scss',
})
export class BurbujaChatbot {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  protected readonly chatbot = inject(ConversacionChatbotService);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly visible = computed(() => {
    const rol = this.sesion.rol();
    return (rol === null || rol === 'CLIENTE') && !RUTA_ADMIN.test(this.url());
  });

  protected abrir(evento: Event): void {
    if (this.chatbot.abierto()) {
      this.chatbot.cerrar();
    } else {
      this.chatbot.abrir(evento.currentTarget as HTMLElement);
    }
  }
}
