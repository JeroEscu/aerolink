import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { RUTA_INICIAR_SESION } from '../rutas';
import { SesionService } from './sesion.service';

/**
 * «Completa tu registro» es solo para el administrador con el registro pendiente. Sin sesión va a
 * iniciar sesión; cualquier otra persona va a su propia página de inicio. El backend valida siempre.
 */
export const pendienteGuard: CanActivateFn = () => {
  const sesion = inject(SesionService);
  const router = inject(Router);

  if (sesion.usuario() === null) {
    return router.createUrlTree([RUTA_INICIAR_SESION]);
  }
  if (sesion.rol() === 'ADMINISTRADOR' && sesion.pendiente()) {
    return true;
  }
  return router.createUrlTree([sesion.rutaDeInicio()]);
};
