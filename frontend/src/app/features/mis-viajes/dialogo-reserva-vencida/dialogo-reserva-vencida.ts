import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';

export interface DatosReservaVencida {
  /** Texto del servidor: «La reserva R000042 ya venció. Superó su plazo de pago (…). Ya no se puede cancelar.» */
  mensaje: string;
}

/**
 * «La reserva ya venció» (`HU16-V3`): un solo botón «Ver historial» (foco inicial) que cierra con
 * `true`; quien lo abre lleva a la pestaña Historial, donde la reserva ya aparece como «Vencida»
 * (clarificación 3 de la 019).
 */
@Component({
  selector: 'app-dialogo-reserva-vencida',
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatIcon],
  templateUrl: './dialogo-reserva-vencida.html',
  styleUrl: './dialogo-reserva-vencida.scss',
})
export class DialogoReservaVencida {
  protected readonly datos = inject<DatosReservaVencida>(MAT_DIALOG_DATA);
}
