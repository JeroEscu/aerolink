import { Genero, TipoDocumento } from '../formularios/validadores';

/** Respuesta de `GET` y `PUT /api/usuarios/yo/perfil`. `suscritoNoticias` es null en un administrador. */
export interface Perfil {
  tipoDocumento: TipoDocumento;
  dni: string;
  nombres: string;
  apellidos: string;
  /** AAAA-MM-DD */
  fechaNacimiento: string;
  lugarNacimiento: string;
  direccionFacturacion: string;
  genero: Genero;
  generoOtro: string | null;
  correo: string;
  usuario: string;
  imagenPerfil: string | null;
  suscritoNoticias: boolean | null;
}
