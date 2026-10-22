import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SesionService } from './sesion.service';

/**
 * Las pantallas de acceso (iniciar sesión, registro, recuperar y restablecer contraseña) son solo
 * para quien no tiene sesión: con sesión se lleva a la página de su rol.
 */
export const sinSesionGuard: CanActivateFn = () => {
  const sesion = inject(SesionService);
  if (sesion.usuario() === null) {
    return true;
  }
  return inject(Router).createUrlTree([sesion.rutaDeInicio()]);
};
