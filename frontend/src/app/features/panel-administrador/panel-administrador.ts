import { Component, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AvisoProximaIteracion } from '../../compartido/aviso-proxima-iteracion/aviso-proxima-iteracion';
import { SesionService } from '../../core/sesion/sesion.service';

export const MENSAJE_CUENTA_ACTIVA = 'Tu cuenta quedó activa.';
export const MENSAJE_CUENTA_ACTIVA_SIN_FOTO =
  'Tu cuenta quedó activa, pero no se pudo guardar tu foto de perfil.';

@Component({
  selector: 'app-panel-administrador',
  imports: [AvisoProximaIteracion],
  templateUrl: './panel-administrador.html',
})
export class PanelAdministrador {
  constructor() {
    // HU-7.1: tras completar el registro se avisa una sola vez (y si la foto no se guardó, también).
    const sesion = inject(SesionService);
    if (sesion.cuentaActivada()) {
      const sinFoto = sesion.fotoNoGuardada();
      sesion.cuentaActivada.set(false);
      sesion.fotoNoGuardada.set(false);
      inject(MatSnackBar).open(
        sinFoto ? MENSAJE_CUENTA_ACTIVA_SIN_FOTO : MENSAJE_CUENTA_ACTIVA,
        'Entendido',
        { duration: 10000 },
      );
    }
  }
}
