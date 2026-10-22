import { DatosRegistroDto } from './datos-registro.dto';

/**
 * Cuerpo de POST /api/auth/completar-registro (CU-07, multipart/form-data;
 * la `imagen` va aparte). Sin `correo` ni `suscritoNoticias`: con
 * `forbidNonWhitelisted` se rechazan. Un solo campo de contraseña.
 */
export class CompletarRegistroDto extends DatosRegistroDto {}
