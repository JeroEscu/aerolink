import { Body, Controller, Get, Post } from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { BilleteraService } from './billetera.service';
import { BilleteraDto, TarjetaDto } from './dto/billetera.dto';
import { RegistrarTarjetaDto } from './dto/registrar-tarjeta.dto';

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
}
