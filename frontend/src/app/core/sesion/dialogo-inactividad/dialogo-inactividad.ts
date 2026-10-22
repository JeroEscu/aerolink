import { Component } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';

/** Lo que elige la persona en el diálogo de inactividad. */
export type RespuestaInactividad = 'seguir' | 'cerrar';

/**
 * Diálogo «Tu sesión está por cerrarse». Se abre un minuto antes del cierre por inactividad;
 * no se cierra con Escape ni con el velo: hay que elegir una de las dos acciones.
 */
@Component({
  selector: 'app-dialogo-inactividad',
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  templateUrl: './dialogo-inactividad.html',
})
export class DialogoInactividad {}
