import { EstadoUsuario } from '../../common/enums/estado-usuario.enum';

/** Administrador en la API: nunca lleva `contrasena_hash` ni la temporal. */
export class AdministradorDto {
  id: string;
  correo: string;
  /** Nulo si la cuenta está pendiente: el usuario provisional es interno. */
  usuario: string | null;
  /** Nulo si la cuenta está pendiente. */
  nombreCompleto: string | null;
  estado: EstadoUsuario;
  /** ISO 8601. */
  fechaCreacion: string;
}

/** Respuesta de reenviar la clave inicial. */
export class MensajeAdministradorDto {
  mensaje: string;
}
