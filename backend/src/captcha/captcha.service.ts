import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const URL_VERIFICACION =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TIEMPO_MAXIMO_MS = 5000;

/** Verifica tokens de Cloudflare Turnstile. Falla cerrado. */
@Injectable()
export class CaptchaService {
  constructor(private readonly config: ConfigService) {}

  /** true solo si Turnstile confirma el token; cualquier rechazo o error de red es false. */
  async verificar(token: string, ip?: string): Promise<boolean> {
    try {
      const cuerpo = new URLSearchParams({
        secret: this.config.getOrThrow<string>('TURNSTILE_SECRET_KEY'),
        response: token,
      });
      if (ip) {
        cuerpo.set('remoteip', ip);
      }
      const respuesta = await fetch(URL_VERIFICACION, {
        method: 'POST',
        body: cuerpo,
        signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
      });
      if (!respuesta.ok) {
        return false;
      }
      const datos = (await respuesta.json()) as { success?: unknown };
      return datos.success === true;
    } catch {
      return false;
    }
  }
}
