import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import {
  DialogoCambiarContrasena,
  MENSAJE_CONTRASENA_CAMBIADA,
} from '../dialogo-cambiar-contrasena/dialogo-cambiar-contrasena';

/**
 * Tarjeta «Contraseña» con el botón «Cambiar contraseña» (HU-4.7). La usan el perfil y la página
 * de root. Al cerrar el diálogo, el foco vuelve a este botón (lo hace MatDialog).
 */
@Component({
  selector: 'app-tarjeta-contrasena',
  imports: [MatButton, MatIcon],
  templateUrl: './tarjeta-contrasena.html',
  styleUrl: './tarjeta-contrasena.scss',
})
export class TarjetaContrasena {
  private readonly dialogo = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);

  protected abrir(): void {
    this.dialogo
      .open<DialogoCambiarContrasena, undefined, boolean>(DialogoCambiarContrasena, {
        width: '480px',
        maxWidth: '95vw',
        autoFocus: 'first-tabbable',
        restoreFocus: true,
      })
      .afterClosed()
      .subscribe((cambiada) => {
        if (cambiada === true) {
          this.snack.open(MENSAJE_CONTRASENA_CAMBIADA, 'Entendido', { duration: 6000 });
        }
      });
  }
}
