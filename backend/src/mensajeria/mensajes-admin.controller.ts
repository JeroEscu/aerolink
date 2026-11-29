import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import {
  MensajeAbiertoDto,
  PaginaBandejaDto,
  PendientesDto,
} from './dto/bandeja.dto';
import { ListarBandejaDto } from './dto/listar-bandeja.dto';
import { MensajeMuroDto } from './dto/muro.dto';
import { ResponderMensajeDto } from './dto/responder-mensaje.dto';
import { MensajesAdminService } from './mensajes-admin.service';

/** Bandeja y respuesta de mensajes (CU-32, HU-29). Solo administradores (MS1). */
@Controller('admin/mensajes')
@Roles(TipoUsuario.ADMINISTRADOR)
export class MensajesAdminController {
  constructor(private readonly servicio: MensajesAdminService) {}

  @Get()
  bandeja(@Query() consulta: ListarBandejaDto): Promise<PaginaBandejaDto> {
    return this.servicio.bandeja(consulta);
  }

  @Get('pendientes')
  pendientes(): Promise<PendientesDto> {
    return this.servicio.pendientes();
  }

  @Get(':id')
  abrir(@Param('id') id: string): Promise<MensajeAbiertoDto> {
    return this.servicio.abrir(id);
  }

  @Post(':id/respuesta')
  responder(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() dto: ResponderMensajeDto,
  ): Promise<MensajeMuroDto> {
    return this.servicio.responder(usuario.id, id, dto);
  }

  /** Sin cuerpo: un cuerpo vacío por error no debe marcar nada (plan §11.7). */
  @Post(':id/marca')
  marcar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id') id: string,
  ): Promise<MensajeMuroDto> {
    return this.servicio.marcar(usuario.id, id);
  }
}
