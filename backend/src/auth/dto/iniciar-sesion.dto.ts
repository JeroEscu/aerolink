import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/**
 * Cuerpo de POST /api/auth/iniciar-sesion. Solo se revisa que haya valores: el
 * formato de la contraseña no se exige aquí, y el identificador es el
 * usuario o el correo.
 */
export class IniciarSesionDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString({ message: 'Escribe tu usuario o correo.' })
  @IsNotEmpty({ message: 'Escribe tu usuario o correo.' })
  @MaxLength(254, { message: 'El usuario o correo es demasiado largo.' })
  identificador: string;

  @IsString({ message: 'Escribe tu contraseña.' })
  @IsNotEmpty({ message: 'Escribe tu contraseña.' })
  @MaxLength(128, { message: 'La contraseña es demasiado larga.' })
  contrasena: string;
}
