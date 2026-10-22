import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { SesionService } from './sesion.service';

/** Como máximo una revalidación cada 2 segundos. */
export const MS_ENTRE_REVALIDACIONES = 2000;

/**
 * Revalidación de la sesión: pide `GET /usuarios/yo` en cada cambio de ruta y cuando la
 * pestaña vuelve a ser visible, solo con token, sin duplicar peticiones en curso. Si root
 * desactivó o eliminó la cuenta, la respuesta es un 401 `CUENTA_NO_DISPONIBLE` y el interceptor
 * cierra la sesión. Otros errores (p. ej. sin red) se ignoran.
 */
@Injectable({ providedIn: 'root' })
export class RevalidacionSesionService {
  private readonly sesion = inject(SesionService);
  private readonly documento = inject(DOCUMENT);
  private enCurso = false;
  private ultima: number | null = null;

  constructor() {
    const suscripcion = inject(Router)
      .events.pipe(filter((evento) => evento instanceof NavigationEnd))
      .subscribe(() => void this.revalidar());

    const alCambiarVisibilidad = () => {
      if (this.documento.visibilityState === 'visible') {
        void this.revalidar();
      }
    };
    this.documento.addEventListener('visibilitychange', alCambiarVisibilidad);

    inject(DestroyRef).onDestroy(() => {
      suscripcion.unsubscribe();
      this.documento.removeEventListener('visibilitychange', alCambiarVisibilidad);
    });
  }

  async revalidar(): Promise<void> {
    if (this.sesion.token() === null || this.enCurso) {
      return;
    }
    const ahora = Date.now();
    if (this.ultima !== null && ahora - this.ultima < MS_ENTRE_REVALIDACIONES) {
      return;
    }
    this.ultima = ahora;
    this.enCurso = true;
    try {
      await this.sesion.cargarUsuario();
    } catch {
      // Un 401 ya lo atendió el interceptor; cualquier otro error se ignora.
    } finally {
      this.enCurso = false;
    }
  }
}
