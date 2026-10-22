import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';

/** Datos del usuario de la petición, leídos de la base (no del token). */
export interface UsuarioAutenticado {
  id: string;
  tipo: TipoUsuario;
  estado: EstadoUsuario;
}

export interface PeticionAutenticada {
  headers: { authorization?: string };
  usuario?: UsuarioAutenticado;
}
