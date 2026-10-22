import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { codigoDeError } from '../errores/error-api';
import { SesionService } from './sesion.service';

/**
 * Agrega el Bearer solo a la API propia; un 401 con sesión la cierra. Si el código es
 * `CUENTA_NO_DISPONIBLE` (root la desactivó o la eliminó), el inicio de sesión lo avisa.
 */
export const autenticacionInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(`${environment.apiUrl}/`)) {
    return next(req);
  }
  const sesion = inject(SesionService);
  const token = sesion.token();
  const peticion =
    token === null ? req : req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });

  return next(peticion).pipe(
    catchError((err: unknown) => {
      // Sin token, un 401 (p. ej. credenciales malas al iniciar sesión) no es una sesión vencida.
      if (err instanceof HttpErrorResponse && err.status === 401 && token !== null) {
        sesion.cerrarSesion(
          codigoDeError(err) === 'CUENTA_NO_DISPONIBLE' ? 'cuenta-no-disponible' : 'manual',
        );
      }
      return throwError(() => err);
    }),
  );
};
