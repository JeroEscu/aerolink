import { NgTemplateOutlet } from '@angular/common';
import { Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink, UrlTree } from '@angular/router';
import { MensajeMuro } from '../../core/modelos/mensaje';
import { textoFechaHoraCorta } from '../../core/modelos/reserva';

/**
 * Muro de mensajes de un cliente, del más antiguo al más reciente: el mensaje a la derecha (Cian
 * suave) con su estado y fecha, y la respuesta a la izquierda con quién respondió. Lo usan el panel
 * del cliente (HU-28) y el mensaje abierto del administrador (HU-29). El texto es siempre plano.
 */
@Component({
  selector: 'app-muro-mensajes',
  imports: [MatIcon, NgTemplateOutlet, RouterLink],
  templateUrl: './muro-mensajes.html',
  styleUrl: './muro-mensajes.scss',
})
export class MuroMensajes {
  readonly mensajes = input.required<MensajeMuro[]>();
  /** Mensaje que se resalta (el que el administrador tiene abierto). */
  readonly resaltado = input<string | null>(null);
  /** Nombre accesible de la lista. */
  readonly etiqueta = input('Mensajes');

  /** Si se da, los mensajes no resaltados son enlaces (solo el administrador; nulo en el panel del cliente). */
  readonly enlaceDe = input<((id: string) => UrlTree | string) | null>(null);
  /** Estado de navegación de esos enlaces (p. ej. `volverA`). */
  readonly estadoEnlace = input<Record<string, unknown> | undefined>(undefined);

  protected nombreEnlace(m: MensajeMuro): string {
    return `Abrir mensaje del ${this.fecha(m.fechaHora)}, ${m.estado === 'PENDIENTE' ? 'Pendiente' : 'Respondido'}`;
  }

  protected fecha(iso: string): string {
    return textoFechaHoraCorta(iso);
  }
}
