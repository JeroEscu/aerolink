import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { environment } from '../../../environments/environment';
import { CargadorTurnstile } from './cargador-turnstile';
import { ApiTurnstile } from './turnstile';

export const MENSAJE_ERROR_CAPTCHA =
  'No se pudo cargar la verificación. Revisa tu conexión y recarga la página.';

/**
 * Widget de Cloudflare Turnstile. `token` es el token vigente (null si aún no se resolvió o si
 * expiró); el formulario lo envía en la cabecera `X-Turnstile-Token`. `reiniciar()` vuelve a
 * pedir la verificación (p. ej. tras un intento fallido, porque un token sirve una sola vez).
 */
@Component({
  selector: 'app-captcha-turnstile',
  imports: [MatIcon],
  templateUrl: './captcha-turnstile.html',
  styleUrl: './captcha-turnstile.scss',
})
export class CaptchaTurnstile {
  private readonly cargador = inject(CargadorTurnstile);
  private readonly contenedor = viewChild.required<ElementRef<HTMLElement>>('contenedor');

  private api: ApiTurnstile | null = null;
  private idWidget: string | null = null;

  readonly token = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  constructor() {
    afterNextRender(() => void this.montar());
    inject(DestroyRef).onDestroy(() => {
      if (this.api && this.idWidget !== null) {
        this.api.remove(this.idWidget);
      }
    });
  }

  reiniciar(): void {
    this.token.set(null);
    if (this.api && this.idWidget !== null) {
      this.api.reset(this.idWidget);
    }
  }

  private async montar(): Promise<void> {
    try {
      this.api = await this.cargador.cargar();
    } catch {
      this.error.set(MENSAJE_ERROR_CAPTCHA);
      return;
    }
    this.idWidget = this.api.render(this.contenedor().nativeElement, {
      sitekey: environment.turnstileSiteKey,
      language: 'es',
      theme: 'light',
      size: 'flexible',
      callback: (token) => this.token.set(token),
      'expired-callback': () => this.token.set(null),
      'error-callback': () => this.token.set(null),
    });
  }
}
