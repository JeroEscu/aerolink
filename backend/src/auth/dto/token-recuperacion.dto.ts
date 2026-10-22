import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** Cuerpo de POST /api/auth/restablecer-contrasena/verificar. */
export class TokenRecuperacionDto {
  @IsString({ message: 'El enlace no es válido.' })
  @IsNotEmpty({ message: 'El enlace no es válido.' })
  @MaxLength(200, { message: 'El enlace no es válido.' })
  token: string;
}
