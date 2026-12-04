import { Component, inject } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { Router } from '@angular/router';
import { RUTA_INICIAR_SESION, RUTA_REGISTRO } from '../../../core/rutas';
import { SesionService } from '../../../core/sesion/sesion.service';

/**
 * Diálogo del visitante al pulsar «Reservar» o «Agregar al carrito»: «Iniciar sesión», «Crear
 * cuenta» o «Cancelar» (con texto desde 600 px; bajo ese ancho, un botón de icono arriba a la
 * derecha). Antes de ir a la otra pantalla guarda la URL del resumen (con vuelos, pasajeros y
 * clases) en `SesionService.volverTrasEntrar`: al entrar como cliente se vuelve a ella.
 */
@Component({
  selector: 'app-dialogo-pedir-sesion',
  imports: [
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatIcon,
    MatIconButton,
  ],
  templateUrl: './dialogo-pedir-sesion.html',
  styleUrl: './dialogo-pedir-sesion.scss',
})
export class DialogoPedirSesion {
  private readonly router = inject(Router);
  private readonly sesion = inject(SesionService);
  private readonly dialogo = inject<MatDialogRef<DialogoPedirSesion>>(MatDialogRef);

  protected iniciarSesion(): void {
    this.ir(RUTA_INICIAR_SESION);
  }

  protected crearCuenta(): void {
    this.ir(RUTA_REGISTRO);
  }

  private ir(ruta: string): void {
    this.sesion.volverTrasEntrar.set(this.router.url);
    this.dialogo.close();
    void this.router.navigateByUrl(ruta);
  }
}
