import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { MENSAJE_RESERVA_NO_ENCONTRADA } from '../reservas/mis-viajes.service';
import {
  ConfirmarSolucionDto,
  PaginaSolucionDto,
  ResultadoSolucionDto,
} from './dto/solucion.dto';
import { SolucionFuerzaMayorService } from './solucion-fuerza-mayor.service';

/** Un id que no es UUID no es de ninguna reserva: 404 en español. */
const IdReserva = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_RESERVA_NO_ENCONTRADA,
    ),
});

/**
 * Solución de la fuerza mayor de una compra (HU-12, E6, E10). Solo el comprador
 * de la reserva (K7): otro cliente recibe 404 y el administrador o root, 403.
 */
@Controller('reservas')
@Roles(TipoUsuario.CLIENTE)
export class SolucionFuerzaMayorController {
  constructor(private readonly solucion: SolucionFuerzaMayorService) {}

  @Get(':id/solucion')
  obtener(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', IdReserva) id: string,
  ): Promise<PaginaSolucionDto> {
    return this.solucion.obtener(id, usuario.id);
  }

  @Post(':id/solucion')
  @HttpCode(200)
  confirmar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', IdReserva) id: string,
    @Body() dto: ConfirmarSolucionDto,
  ): Promise<ResultadoSolucionDto> {
    return this.solucion.confirmar(id, usuario.id, dto);
  }
}
