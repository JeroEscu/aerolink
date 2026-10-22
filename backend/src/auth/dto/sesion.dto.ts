import { UsuarioYoDto } from '../../usuarios/dto/usuario-yo.dto';

/** Token renovado: respuesta de POST /api/auth/renovar. */
export class TokenDto {
  token: string;
  /** Instante en que vence el token (ISO 8601, UTC). */
  expiraEn: string;
}

/** Respuesta de iniciar sesión (y base del registro). Nunca incluye el hash. */
export class SesionDto extends TokenDto {
  usuario: UsuarioYoDto;
}

/** Respuesta de POST /api/auth/completar-registro: el token no cambia. */
export class CompletarRegistroRespuestaDto {
  usuario: UsuarioYoDto;
  /** `null` si no se envió imagen; `false` si falló el almacenamiento. */
  fotoGuardada: boolean | null;
}

/** Respuesta de POST /api/auth/registro. */
export class RegistroRespuestaDto extends SesionDto {
  /** `null` si no se envió imagen; `false` si falló el almacenamiento. */
  fotoGuardada: boolean | null;
}
