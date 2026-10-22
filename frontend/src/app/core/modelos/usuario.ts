export type TipoUsuario = 'ROOT' | 'ADMINISTRADOR' | 'CLIENTE';

export type EstadoUsuario = 'PENDIENTE_REGISTRO' | 'ACTIVO' | 'BLOQUEADO' | 'DESACTIVADO';

/** Respuesta de `GET /api/usuarios/yo`. `usuario` es null mientras el registro está pendiente. */
export interface UsuarioActual {
  id: string;
  usuario: string | null;
  correo: string;
  tipo: TipoUsuario;
  estado: EstadoUsuario;
  /** Nombres, apellidos e imagen: null en root y mientras el registro está pendiente. */
  nombres: string | null;
  apellidos: string | null;
  imagenPerfil: string | null;
}
