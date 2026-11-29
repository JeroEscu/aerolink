import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { AvisoRecomendacionesDto } from './dto/aviso-recomendaciones.dto';
import { RecomendacionesDto } from './dto/recomendaciones.dto';
import { SeccionRecomendacionesDto } from './dto/seccion-recomendaciones.dto';
import { RecomendacionesService } from './recomendaciones.service';

/** Recomendaciones del cliente (CU-30, HU-27). Solo clientes (RV13). */
@Controller('recomendaciones')
@Roles(TipoUsuario.CLIENTE)
export class RecomendacionesController {
  constructor(private readonly servicio: RecomendacionesService) {}

  @Post('apertura')
  @HttpCode(200)
  abrir(
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<RecomendacionesDto> {
    return this.servicio.abrir(usuario.id);
  }

  @Post('actualizacion')
  @HttpCode(200)
  actualizar(
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<RecomendacionesDto> {
    return this.servicio.actualizar(usuario.id);
  }

  @Post('seccion')
  @HttpCode(200)
  seccion(
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<SeccionRecomendacionesDto> {
    return this.servicio.seccion(usuario.id);
  }

  @Get('aviso')
  aviso(
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<AvisoRecomendacionesDto> {
    return this.servicio.aviso(usuario.id);
  }
}
