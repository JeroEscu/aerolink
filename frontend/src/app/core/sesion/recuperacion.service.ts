import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export const MENSAJE_SOLICITUD_ENVIADA =
  'Si el correo pertenece a una cuenta habilitada, te enviamos un enlace para restablecer la contraseña.';
export const MENSAJE_CONTRASENA_ACTUALIZADA =
  'Tu contraseña se actualizó. Ya puedes iniciar sesión.';

/** Recuperación de contraseña (HU-3). Todos los métodos propagan el error de HTTP. */
@Injectable({ providedIn: 'root' })
export class RecuperacionService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/auth`;

  /** Pide el enlace. La respuesta es siempre la misma, exista o no la cuenta. */
  async solicitar(correo: string, tokenCaptcha: string): Promise<string> {
    const { mensaje } = await firstValueFrom(
      this.http.post<{ mensaje: string }>(
        `${this.base}/recuperar-contrasena`,
        { correo: correo.trim() },
        { headers: { 'X-Turnstile-Token': tokenCaptcha } },
      ),
    );
    return mensaje;
  }

  /** Comprueba el enlace al abrir la pantalla. Un enlace inválido responde 400 `ENLACE_INVALIDO`. */
  async verificar(token: string): Promise<void> {
    await firstValueFrom(
      this.http.post<{ valido: boolean }>(`${this.base}/restablecer-contrasena/verificar`, {
        token,
      }),
    );
  }

  /** Guarda la contraseña nueva. No inicia sesión. */
  async restablecer(token: string, contrasena: string): Promise<string> {
    const { mensaje } = await firstValueFrom(
      this.http.post<{ mensaje: string }>(`${this.base}/restablecer-contrasena`, {
        token,
        contrasena,
      }),
    );
    return mensaje;
  }
}
