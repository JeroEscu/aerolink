import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import {
  BilleteraService,
  MENSAJE_TARJETA_NO_ENCONTRADA,
} from './billetera.service';
import {
  BilleteraDto,
  PaginaMovimientosDto,
  RecargaDto,
  TarjetaDto,
} from './dto/billetera.dto';
import { FiltroMovimientosDto } from './dto/filtro-movimientos.dto';
import { RecargarDto } from './dto/recargar.dto';
import { RegistrarTarjetaDto } from './dto/registrar-tarjeta.dto';

/** Un id que no es UUID no es de ninguna tarjeta: 404 en español. */
const IdTarjeta = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_TARJETA_NO_ENCONTRADA,
    ),
});

/** Billetera del cliente (CU-23 a CU-25). Solo clientes (K7). */
@Controller('billetera')
@Roles(TipoUsuario.CLIENTE)
export class BilleteraController {
  constructor(private readonly servicio: BilleteraService) {}

  @Get()
  consultar(
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<BilleteraDto> {
    return this.servicio.consultar(usuario.id);
  }

  @Post('tarjetas')
  registrar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: RegistrarTarjetaDto,
  ): Promise<TarjetaDto> {
    return this.servicio.registrar(usuario.id, dto);
  }

  @Post('tarjetas/:id/recargas')
  recargar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', IdTarjeta) id: string,
    @Body() dto: RecargarDto,
  ): Promise<RecargaDto> {
    return this.servicio.recargar(usuario.id, id, dto.monto);
  }

  @Get('tarjetas/:id/movimientos')
  movimientos(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', IdTarjeta) id: string,
    @Query() consulta: FiltroMovimientosDto,
  ): Promise<PaginaMovimientosDto> {
    return this.servicio.movimientos(usuario.id, id, consulta);
  }
}
