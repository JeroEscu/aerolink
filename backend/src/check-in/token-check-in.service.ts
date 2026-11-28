import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { CHECKIN_TOKEN_MINUTOS } from './constantes-check-in';

/** Audiencia propia del token de check-in: la sesión no la tiene (plan §4.1). */
export const AUDIENCIA_CHECKIN = 'aerolink-checkin';
/** Propósito del token; el guard de sesión rechaza todo token con `prp`. */
export const PROPOSITO_CHECKIN = 'CHECKIN';

export const MENSAJE_CHECKIN_VENCIDO =
  'Tu check-in se venció. Busca tu reserva otra vez.';

export type ModalidadToken = 'RAPIDO' | 'IDENTIFICADO';

/** Tiquete verificado en «Iniciar», con el correo donde irá su pasabordo. */
export interface TiqueteVerificado {
  id: string;
  correo: string;
}

/** Lo que autoriza un token de check-in (plan §4.1). */
export interface CargaCheckin {
  /** Id de la reserva (la compra). */
  res: string;
  mod: ModalidadToken;
  /** Cliente de la sesión; solo con `mod` IDENTIFICADO. */
  cli?: string;
  /** Tiquetes verificados; ausente antes de «Iniciar». */
  tiq?: TiqueteVerificado[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Emite y verifica los tokens de check-in (HS256, mismo `JWT_SECRET`, plan
 * §4.1): `audience` propia, `prp = 'CHECKIN'`, sin `sub`. No sirve como
 * sesión y la sesión no sirve como token de check-in.
 */
@Injectable()
export class TokenCheckinService {
  constructor(private readonly jwt: JwtService) {}

  emitir(carga: CargaCheckin): Promise<string> {
    return this.jwt.signAsync(
      {
        prp: PROPOSITO_CHECKIN,
        res: carga.res,
        mod: carga.mod,
        ...(carga.cli ? { cli: carga.cli } : {}),
        ...(carga.tiq ? { tiq: carga.tiq } : {}),
      },
      { audience: AUDIENCIA_CHECKIN, expiresIn: CHECKIN_TOKEN_MINUTOS * 60 },
    );
  }

  /**
   * @throws ErrorApi 409 `CHECKIN_VENCIDO` si falta, venció, no es de check-in
   *   o su contenido no es el esperado (no es 401: cerraría la sesión, plan §4.1).
   */
  async verificar(token: string | undefined): Promise<CargaCheckin> {
    if (!token) {
      throw this.vencido();
    }
    let carga: Record<string, unknown>;
    try {
      carga = await this.jwt.verifyAsync<Record<string, unknown>>(token, {
        algorithms: ['HS256'],
        audience: AUDIENCIA_CHECKIN,
      });
    } catch {
      throw this.vencido();
    }
    const { prp, res, mod, cli, tiq, sub } = carga;
    const tiquetesValidos =
      tiq === undefined ||
      (Array.isArray(tiq) &&
        tiq.every(
          (t: unknown) =>
            typeof t === 'object' &&
            t !== null &&
            typeof (t as TiqueteVerificado).id === 'string' &&
            UUID.test((t as TiqueteVerificado).id) &&
            typeof (t as TiqueteVerificado).correo === 'string',
        ));
    if (
      prp !== PROPOSITO_CHECKIN ||
      sub !== undefined ||
      typeof res !== 'string' ||
      !UUID.test(res) ||
      (mod !== 'RAPIDO' && mod !== 'IDENTIFICADO') ||
      (mod === 'IDENTIFICADO' &&
        (typeof cli !== 'string' || !UUID.test(cli))) ||
      (mod === 'RAPIDO' && cli !== undefined) ||
      !tiquetesValidos
    ) {
      throw this.vencido();
    }
    return {
      res,
      mod,
      ...(typeof cli === 'string' ? { cli } : {}),
      ...(tiq === undefined ? {} : { tiq: tiq as TiqueteVerificado[] }),
    };
  }

  private vencido(): ErrorApi {
    return new ErrorApi(
      409,
      CODIGOS_ERROR.CHECKIN_VENCIDO,
      MENSAJE_CHECKIN_VENCIDO,
    );
  }
}
