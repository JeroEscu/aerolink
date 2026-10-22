export type EstadoAdministrador = 'ACTIVO' | 'BLOQUEADO' | 'DESACTIVADO' | 'PENDIENTE_REGISTRO';

/** `AdministradorDto` del backend. `usuario` y `nombreCompleto` son null si la cuenta está pendiente. */
export interface Administrador {
  id: string;
  correo: string;
  usuario: string | null;
  nombreCompleto: string | null;
  estado: EstadoAdministrador;
  /** ISO 8601 */
  fechaCreacion: string;
}

export interface RespuestaMensaje {
  mensaje: string;
}

/** Respuesta de `GET /api/administradores`. Una página fuera de rango trae `elementos: []`. */
export interface PaginaAdministradores {
  elementos: Administrador[];
  total: number;
  pagina: number;
  tamano: number;
}
