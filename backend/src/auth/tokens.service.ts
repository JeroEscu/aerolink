import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { TokenDto } from './dto/sesion.dto';

/** Emite los JWT de sesión: `{ sub }` y vigencia de `JWT_EXPIRES_IN_SECONDS`. */
@Injectable()
export class TokensService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async emitir(idUsuario: string): Promise<TokenDto> {
    const vigencia = Number(this.config.getOrThrow('JWT_EXPIRES_IN_SECONDS'));
    const token = await this.jwt.signAsync({ sub: idUsuario });
    return {
      token,
      expiraEn: new Date(Date.now() + vigencia * 1000).toISOString(),
    };
  }
}
