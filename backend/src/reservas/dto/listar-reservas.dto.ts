import { Transform } from 'class-transformer';
import { IsOptional } from 'class-validator';
import { Cumple } from '../../common/validaciones/cumple';

/** Consulta de GET /api/reservas: solo la página (clarificación 4). */
export class ListarReservasDto {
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
