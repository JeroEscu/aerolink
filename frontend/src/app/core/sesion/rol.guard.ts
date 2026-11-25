import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { TipoUsuario } from '../modelos/usuario';
import { RUTA_INICIAR_SESION } from '../rutas';
import { SesionService } from './sesion.service';

/**
 * Deja pasar solo a los usuarios con uno de los roles. Sin sesión guarda la página pedida y va a
 * iniciar sesión; con otro rol (o con el registro pendiente) va a su propia página de inicio. El
 * backend valida siempre.
 */
export const rolGuard =
  (...tipos: TipoUsuario[]): CanActivateFn =>
  (_ruta, estado) => {
    const sesion = inject(SesionService);
    const router = inject(Router);
    const rol = sesion.rol();

    if (rol === null) {
      // Tras entrar se vuelve a esta página si `rutaTrasEntrar` la acepta (el enlace del correo).
      sesion.volverTrasEntrar.set(estado.url);
      return router.createUrlTree([RUTA_INICIAR_SESION]);
    }
    if (!sesion.pendiente() && tipos.includes(rol)) {
      return true;
    }
    return router.createUrlTree([sesion.rutaDeInicio()]);
  };
