import { Transform } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';
import { TipoMovimiento } from '../../common/enums/tipo-movimiento.enum';
import { Cumple } from '../../common/validaciones/cumple';

/** Consulta de GET /api/billetera/tarjetas/:id/movimientos: página y filtro por tipo. */
export class FiltroMovimientosDto {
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

  @IsOptional()
  @IsEnum(TipoMovimiento, {
    message: 'El tipo debe ser RECARGA, PAGO o REINTEGRO.',
  })
  tipo?: TipoMovimiento;
}
