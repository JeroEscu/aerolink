import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { ApiTurnstile } from './turnstile';

export const URL_SCRIPT_TURNSTILE =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** Carga el script de Turnstile una sola vez, aunque haya varios widgets. */
@Injectable({ providedIn: 'root' })
export class CargadorTurnstile {
  private readonly documento = inject(DOCUMENT);
  private promesa: Promise<ApiTurnstile> | null = null;

  cargar(): Promise<ApiTurnstile> {
    const ventana = this.documento.defaultView as Window;
    if (ventana.turnstile) {
      return Promise.resolve(ventana.turnstile);
    }
    this.promesa ??= new Promise<ApiTurnstile>((resolver, rechazar) => {
      const script = this.documento.createElement('script');
      script.src = URL_SCRIPT_TURNSTILE;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (ventana.turnstile) {
          resolver(ventana.turnstile);
        } else {
          this.fallar(script, rechazar);
        }
      };
      script.onerror = () => this.fallar(script, rechazar);
      this.documento.head.appendChild(script);
    });
    return this.promesa;
  }

  // Tras un fallo se quita el script para que un nuevo intento pueda volver a cargarlo.
  private fallar(script: HTMLScriptElement, rechazar: (motivo: Error) => void): void {
    script.remove();
    this.promesa = null;
    rechazar(new Error('No se pudo cargar Turnstile.'));
  }
}
