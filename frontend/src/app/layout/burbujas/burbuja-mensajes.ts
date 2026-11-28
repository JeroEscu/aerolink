import { Component, computed, effect, inject, untracked } from '@angular/core';
import { MatFabButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { ContadorMensajesService } from '../../core/mensajes/contador-mensajes.service';
import { PanelMensajesService } from '../../core/mensajes/panel-mensajes.service';
import { SesionService } from '../../core/sesion/sesion.service';

/**
 * Burbuja de mensajes (HU-28, `AP4-V2`): solo el cliente con sesión activa. Muestra el contador de
 * respuestas sin ver (se refresca al entrar y en cada navegación) y abre el panel sin cambiar la URL.
 */
@Component({
  selector: 'app-burbuja-mensajes',
  imports: [MatFabButton, MatIcon],
  templateUrl: './burbuja-mensajes.html',
  styleUrl: './burbuja-mensajes.scss',
})
export class BurbujaMensajes {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly contador = inject(ContadorMensajesService);
  private readonly panel = inject(PanelMensajesService);

  protected readonly visible = computed(
    () => this.sesion.rol() === 'CLIENTE' && !this.sesion.pendiente(),
  );
  protected readonly cantidad = this.contador.cantidad;

  /** «Abrir mensajes» o «Abrir mensajes, 2 respuestas nuevas». */
  protected readonly nombre = computed(() => {
    const n = this.cantidad();
    return n === 0
      ? 'Abrir mensajes'
      : `Abrir mensajes, ${n === 1 ? '1 respuesta nueva' : n + ' respuestas nuevas'}`;
  });
  protected readonly anuncio = computed(() => {
    const n = this.cantidad();
    return n === 0 ? '' : n === 1 ? '1 respuesta nueva' : `${n} respuestas nuevas`;
  });

  private readonly navegacion = toSignal(
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)),
  );

  constructor() {
    // Contador al entrar y en cada navegación (MS2: sin tiempo real). El panel abierto lo maneja él.
    effect(() => {
      this.navegacion();
      if (this.visible() && !this.panel.abierto()) {
        untracked(() => void this.contador.refrescar());
      }
    });
  }

  protected abrir(evento: Event): void {
    this.panel.abrir(evento.currentTarget as HTMLElement);
  }
}
