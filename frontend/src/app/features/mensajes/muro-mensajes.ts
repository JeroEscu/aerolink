import { Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MensajeMuro } from '../../core/modelos/mensaje';
import { textoFechaHoraCorta } from '../../core/modelos/reserva';

/**
 * Muro de mensajes de un cliente, del más antiguo al más reciente: el mensaje a la derecha (Cian
 * suave) con su estado y fecha, y la respuesta a la izquierda con quién respondió. Lo usan el panel
 * del cliente (HU-28) y el mensaje abierto del administrador (HU-29). El texto es siempre plano.
 */
@Component({
  selector: 'app-muro-mensajes',
  imports: [MatIcon],
  templateUrl: './muro-mensajes.html',
  styleUrl: './muro-mensajes.scss',
})
export class MuroMensajes {
  readonly mensajes = input.required<MensajeMuro[]>();
  /** Mensaje que se resalta (el que el administrador tiene abierto). */
  readonly resaltado = input<string | null>(null);
  /** Nombre accesible de la lista. */
  readonly etiqueta = input('Mensajes');

  protected fecha(iso: string): string {
    return textoFechaHoraCorta(iso);
  }
}
