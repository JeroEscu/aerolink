import { Component, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AvisoProximaIteracion } from '../../compartido/aviso-proxima-iteracion/aviso-proxima-iteracion';
import { SesionService } from '../../core/sesion/sesion.service';

export const MENSAJE_FOTO_NO_GUARDADA =
  'Tu cuenta se creó, pero no se pudo guardar tu foto de perfil.';

@Component({
  selector: 'app-inicio-cliente',
  imports: [AvisoProximaIteracion],
  templateUrl: './inicio-cliente.html',
})
export class InicioCliente {
  constructor() {
    // HU-1.7: el registro creó la cuenta pero la foto no se guardó; se avisa una sola vez.
    const sesion = inject(SesionService);
    if (sesion.fotoNoGuardada()) {
      sesion.fotoNoGuardada.set(false);
      inject(MatSnackBar).open(MENSAJE_FOTO_NO_GUARDADA, 'Entendido', { duration: 10000 });
    }
  }
}
