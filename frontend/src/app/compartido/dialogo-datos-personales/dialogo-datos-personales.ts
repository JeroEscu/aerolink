import { Component } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';

/**
 * Diálogo «Tratamiento de datos personales».
 * Texto literal de la autorización de tratamiento de datos personales.
 */
@Component({
  selector: 'app-dialogo-datos-personales',
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  templateUrl: './dialogo-datos-personales.html',
  styleUrl: './dialogo-datos-personales.scss',
})
export class DialogoDatosPersonales {}
