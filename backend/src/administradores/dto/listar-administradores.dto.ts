import { Transform } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';
import { EstadoUsuario } from '../../common/enums/estado-usuario.enum';
import { Cumple } from '../../common/validaciones/cumple';

/** Consulta de GET /api/administradores: filtro por estado y página. */
export class ListarAdministradoresDto {
  @IsOptional()
  @IsEnum(EstadoUsuario, {
    message:
      'El estado debe ser ACTIVO, BLOQUEADO, DESACTIVADO o PENDIENTE_REGISTRO.',
  })
  estado?: EstadoUsuario;

  /** Los parámetros de la URL llegan como texto: se convierten antes de validar. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @Cumple(
    (valor) =>
      typeof valor === 'number' &&
      Number.isInteger(valor) &&
      valor >= 1 &&
      valor <= 1_000_000,
    'La página debe ser un número entero de 1 en adelante.',
  )
  pagina?: number;
}
