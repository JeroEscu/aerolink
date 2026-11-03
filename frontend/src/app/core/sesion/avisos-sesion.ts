import { inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SesionService } from './sesion.service';

export const MENSAJE_FOTO_NO_GUARDADA =
  'Tu cuenta se creó, pero no se pudo guardar tu foto de perfil.';
export const MENSAJE_CUENTA_ACTIVA = 'Tu cuenta quedó activa.';
export const MENSAJE_CUENTA_ACTIVA_SIN_FOTO =
  'Tu cuenta quedó activa, pero no se pudo guardar tu foto de perfil.';

/**
 * Avisos de una sola vez tras crear la cuenta (HU-1.7) o completar el registro del administrador
 * (HU-7.1). Se llama desde la primera pantalla de inicio de cada rol (`/` y `/admin/vuelos`), en
 * un contexto de inyección.
 */
export function mostrarAvisosDeSesion(): void {
  const sesion = inject(SesionService);
  const snack = inject(MatSnackBar);
  if (sesion.cuentaActivada()) {
    const sinFoto = sesion.fotoNoGuardada();
    sesion.cuentaActivada.set(false);
    sesion.fotoNoGuardada.set(false);
    snack.open(sinFoto ? MENSAJE_CUENTA_ACTIVA_SIN_FOTO : MENSAJE_CUENTA_ACTIVA, 'Entendido', {
      duration: 10000,
    });
  } else if (sesion.fotoNoGuardada()) {
    sesion.fotoNoGuardada.set(false);
    snack.open(MENSAJE_FOTO_NO_GUARDADA, 'Entendido', { duration: 10000 });
  }
}
