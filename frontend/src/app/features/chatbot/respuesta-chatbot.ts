import { Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { DESTINOS_ENLACE } from '../../core/chatbot/destinos-enlace';
import { OPCIONES_MENU, OpcionMenu } from '../../core/chatbot/constantes-chatbot';
import { ContenidoBot, CriteriosVerTodos, DestinoEnlace } from '../../core/modelos/chatbot';
import { formatoPesos } from '../../core/modelos/vuelo';

/**
 * Lo que dice el asistente en un mensaje: bloques de texto (las negritas llegan como partes, nunca
 * como HTML), vuelos y acciones. Todo se pinta con interpolación; no usa `innerHTML`. Los clics
 * salen como eventos: el panel decide qué hacer con ellos.
 */
@Component({
  selector: 'app-respuesta-chatbot',
  imports: [MatButton, MatIcon],
  templateUrl: './respuesta-chatbot.html',
  styleUrl: './respuesta-chatbot.scss',
})
export class RespuestaChatbot {
  readonly contenido = input.required<ContenidoBot>();

  readonly elegirOpcion = output<OpcionMenu>();
  readonly volverAlMenu = output<void>();
  readonly abrirEnlace = output<DestinoEnlace>();
  readonly verTodos = output<CriteriosVerTodos>();
  readonly buscarDeNuevo = output<void>();
  readonly omitirFecha = output<void>();
  readonly verVuelo = output<number>();

  protected readonly opciones = OPCIONES_MENU;
  protected readonly destinos = DESTINOS_ENLACE;
  protected readonly pesos = formatoPesos;
}
