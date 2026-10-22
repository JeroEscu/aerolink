import { EstadoUsuario } from '../../common/enums/estado-usuario.enum';
import { TipoUsuario } from '../../common/enums/tipo-usuario.enum';

/** Respuesta de GET /api/usuarios/yo. Nunca incluye contrasena_hash. */
export class UsuarioYoDto {
  id: string;
  /** Nulo si la cuenta está PENDIENTE_REGISTRO: el usuario provisional es interno. */
  usuario: string | null;
  correo: string;
  tipo: TipoUsuario;
  estado: EstadoUsuario;
  /** Nulos en root y en un administrador con registro pendiente. */
  nombres: string | null;
  apellidos: string | null;
  imagenPerfil: string | null;
}
