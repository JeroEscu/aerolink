import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { CancelacionReservaService } from './cancelacion-reserva.service';
import { ConfirmarReservaDto } from './dto/confirmar-reserva.dto';
import { CotizacionDto } from './dto/cotizacion.dto';
import { CotizarReservaDto } from './dto/cotizar-reserva.dto';
import { ListarReservasDto } from './dto/listar-reservas.dto';
import {
  PaginaReservasDto,
  ReservaDto,
  ReservasCreadasDto,
} from './dto/reserva.dto';
import { ValidarViajerosDto } from './dto/validar-viajeros.dto';
import {
  MENSAJE_RESERVA_NO_ENCONTRADA,
  MisViajesService,
} from './mis-viajes.service';
import { ReservasService } from './reservas.service';

/** Un id que no es UUID no es de ninguna reserva: 404 en español. */
const IdReserva = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_RESERVA_NO_ENCONTRADA,
    ),
});

/** Reservas del cliente (CU-17, CU-18). Solo clientes (K7). */
@Controller('reservas')
@Roles(TipoUsuario.CLIENTE)
export class ReservasController {
  constructor(
    private readonly reservas: ReservasService,
    private readonly misViajes: MisViajesService,
    private readonly cancelacion: CancelacionReservaService,
  ) {}

  @Post('cotizacion')
  @HttpCode(200)
  cotizar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: CotizarReservaDto,
  ): Promise<CotizacionDto> {
    return this.reservas.cotizar(usuario.id, dto);
  }

  @Post('validacion-viajeros')
  @HttpCode(204)
  validarViajeros(@Body() dto: ValidarViajerosDto): Promise<void> {
    return this.reservas.validarViajeros(dto);
  }

  @Post()
  confirmar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: ConfirmarReservaDto,
  ): Promise<ReservasCreadasDto> {
    return this.reservas.confirmar(usuario.id, dto);
  }

  @Get()
  listar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() consulta: ListarReservasDto,
  ): Promise<PaginaReservasDto> {
    return this.misViajes.listar(usuario.id, consulta.pagina);
  }

  @Get(':id')
  detalle(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', IdReserva) id: string,
  ): Promise<ReservaDto> {
    return this.misViajes.detalle(usuario.id, id);
  }

  @Post(':id/cancelacion')
  @HttpCode(200)
  cancelar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', IdReserva) id: string,
  ): Promise<ReservaDto> {
    return this.cancelacion.cancelar(usuario.id, id);
  }
}
