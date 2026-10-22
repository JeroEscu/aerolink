import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';

export interface DatosDialogoConfirmacion {
  titulo: string;
  mensaje: string;
  /** Texto del botón de acción, p. ej. «Eliminar». */
  accion: string;
  /** Acción destructiva: el botón va en color de error. */
  destructiva?: boolean;
}

/**
 * Diálogo genérico de confirmación. Se cierra con `true` al confirmar y con `false` al cancelar
 * (o `undefined` con Escape o el velo). El foco inicial queda en «Cancelar».
 */
@Component({
  selector: 'app-dialogo-confirmacion',
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  templateUrl: './dialogo-confirmacion.html',
  styleUrl: './dialogo-confirmacion.scss',
})
export class DialogoConfirmacion {
  protected readonly datos = inject<DatosDialogoConfirmacion>(MAT_DIALOG_DATA);
}
