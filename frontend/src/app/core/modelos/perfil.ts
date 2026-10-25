import { Genero, TipoDocumento } from '../formularios/validadores';

/**
 * Respuesta de `GET` y `PUT /api/usuarios/yo/perfil`. Sin lugar de nacimiento (CC1).
 * `suscritoNoticias` es null en un administrador.
 */
export interface Perfil {
  tipoDocumento: TipoDocumento;
  dni: string;
  nombres: string;
  apellidos: string;
  /** AAAA-MM-DD */
  fechaNacimiento: string;
  /** Solo el cliente tiene dirección de facturación: en un administrador es null (CC3). */
  direccionFacturacion: string | null;
  genero: Genero;
  generoOtro: string | null;
  correo: string;
  usuario: string;
  imagenPerfil: string | null;
  suscritoNoticias: boolean | null;
}
