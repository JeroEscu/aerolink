import { Genero } from '../../common/enums/genero.enum';
import { TipoDocumento } from '../../common/enums/tipo-documento.enum';

/** Respuesta de GET y PUT /api/usuarios/yo/perfil. Nunca incluye contrasena_hash. */
export class PerfilDto {
  tipoDocumento: TipoDocumento | null;
  dni: string | null;
  nombres: string | null;
  apellidos: string | null;
  /** AAAA-MM-DD, sin zona horaria. */
  fechaNacimiento: string | null;
  /** `null` en un administrador. */
  direccionFacturacion: string | null;
  genero: Genero | null;
  generoOtro: string | null;
  correo: string;
  usuario: string;
  imagenPerfil: string | null;
  /** `null` en un administrador. */
  suscritoNoticias: boolean | null;
}
