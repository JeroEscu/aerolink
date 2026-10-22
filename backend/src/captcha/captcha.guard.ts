import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { CaptchaService } from './captcha.service';

export const CABECERA_TURNSTILE = 'x-turnstile-token';
const LARGO_MAXIMO_TOKEN = 2048;

interface PeticionConCaptcha {
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
}

/**
 * Exige un token válido de Turnstile en la cabecera `X-Turnstile-Token`
 * (sirve igual para JSON y multipart). Se aplica con @UseGuards(CaptchaGuard).
 */
@Injectable()
export class CaptchaGuard implements CanActivate {
  constructor(private readonly captcha: CaptchaService) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const peticion = contexto.switchToHttp().getRequest<PeticionConCaptcha>();
    const valor = peticion.headers[CABECERA_TURNSTILE];
    const token = (Array.isArray(valor) ? valor[0] : valor)?.trim();

    if (!token) {
      throw this.invalido('Completa la verificación de seguridad.');
    }
    if (
      token.length > LARGO_MAXIMO_TOKEN ||
      !(await this.captcha.verificar(token, peticion.ip))
    ) {
      throw this.invalido(
        'No se pudo verificar la seguridad. Inténtalo de nuevo.',
      );
    }
    return true;
  }

  private invalido(mensaje: string): ErrorApi {
    return new ErrorApi(400, CODIGOS_ERROR.CAPTCHA_INVALIDO, mensaje);
  }
}
