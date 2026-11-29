import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SesionService } from '../../core/sesion/sesion.service';

/**
 * `/recomendaciones` es solo para el cliente (P10b). Sin sesión lleva al inicio (no a iniciar
 * sesión); con otro rol o con el registro pendiente, a la página de inicio de ese usuario. El
 * backend valida siempre.
 */
export const recomendacionesGuard: CanActivateFn = () => {
  const sesion = inject(SesionService);
  if (sesion.rol() === 'CLIENTE' && !sesion.pendiente()) {
    return true;
  }
  return inject(Router).createUrlTree([sesion.rutaDeInicio()]);
};
