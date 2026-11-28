import { Transform } from 'class-transformer';
import { IsOptional } from 'class-validator';
import { TipoNoticia } from '../../common/enums/tipo-noticia.enum';
import { Cumple } from '../../common/validaciones/cumple';

/** Consulta de GET /api/noticias: la página y el tipo (NT1). */
export class ListarNoticiasDto {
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

  /** Sin `tipo` se listan todas. */
  @IsOptional()
  @Cumple(
    (valor) =>
      typeof valor === 'string' &&
      (Object.values(TipoNoticia) as string[]).includes(valor),
    'El tipo de noticia debe ser VUELO, PROMOCION o CANCELACION.',
  )
  tipo?: TipoNoticia;
}
