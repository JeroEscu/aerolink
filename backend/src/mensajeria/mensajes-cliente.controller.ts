import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { EnviarMensajeDto } from './dto/enviar-mensaje.dto';
import { MensajeMuroDto, MuroDto, NoVistasDto } from './dto/muro.dto';
import { MensajesClienteService } from './mensajes-cliente.service';

/** Mensajería del cliente (CU-31, HU-28). Solo clientes (MS1, MS6). */
@Controller('mensajes')
@Roles(TipoUsuario.CLIENTE)
export class MensajesClienteController {
  constructor(private readonly servicio: MensajesClienteService) {}

  @Post('apertura')
  @HttpCode(200)
  abrir(@UsuarioActual() usuario: UsuarioAutenticado): Promise<MuroDto> {
    return this.servicio.abrir(usuario.id);
  }

  @Post()
  enviar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: EnviarMensajeDto,
  ): Promise<MensajeMuroDto> {
    return this.servicio.enviar(usuario.id, dto);
  }

  @Get('no-vistas')
  noVistas(@UsuarioActual() usuario: UsuarioAutenticado): Promise<NoVistasDto> {
    return this.servicio.noVistas(usuario.id);
  }
}
