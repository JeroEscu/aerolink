import { Transform } from 'class-transformer';
import { IsOptional } from 'class-validator';
import { Cumple } from '../../common/validaciones/cumple';

export const ESTADOS_BANDEJA = ['PENDIENTE', 'RESPONDIDO'] as const;
export type EstadoBandeja = (typeof ESTADOS_BANDEJA)[number];

/** Consulta de GET /api/admin/mensajes: estado (por defecto PENDIENTE) y página. */
export class ListarBandejaDto {
  @IsOptional()
  @Cumple(
    (valor) =>
      typeof valor === 'string' &&
      (ESTADOS_BANDEJA as readonly string[]).includes(valor),
    'El estado debe ser PENDIENTE o RESPONDIDO.',
  )
  estado?: EstadoBandeja;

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
