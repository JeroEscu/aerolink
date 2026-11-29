import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { RUTA_INICIO } from '../rutas';
import { rolGuard } from '../sesion/rol.guard';
import { PanelMensajesService } from './panel-mensajes.service';

/**
 * `/mensajes` (enlace del correo de respuesta): abre el panel de mensajes sobre el inicio y
 * redirige a `/`, así al cerrar el panel el cliente queda en el inicio (clarificación 9.3). Sin
 * sesión guarda `/mensajes` y pide iniciar sesión; otro rol va a su inicio (lo decide `rolGuard`).
 */
export const abrirMensajesGuard: CanActivateFn = (ruta, estado) => {
  const permitido = rolGuard('CLIENTE')(ruta, estado) as boolean | UrlTree;
  if (permitido !== true) {
    return permitido;
  }
  inject(PanelMensajesService).abrir(null);
  return inject(Router).createUrlTree([RUTA_INICIO]);
};
