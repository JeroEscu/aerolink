import { UsuarioActual } from './usuario';

/** Respuesta de `POST /api/auth/registro` y de `POST /api/auth/iniciar-sesion` (plan 002 §3). */
export interface RespuestaSesion {
  token: string;
  expiraEn: string;
  usuario: UsuarioActual;
}

/** `fotoGuardada` es null si no se envió imagen y false si falló la subida. */
export interface RespuestaRegistro extends RespuestaSesion {
  fotoGuardada: boolean | null;
}

/** Respuesta de `POST /api/auth/completar-registro` (HU-7): el token no cambia. */
export interface RespuestaCompletarRegistro {
  usuario: UsuarioActual;
  fotoGuardada: boolean | null;
}
