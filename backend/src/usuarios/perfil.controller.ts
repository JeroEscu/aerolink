import {
  Body,
  Controller,
  Get,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { TAMANO_MAXIMO_BYTES } from '../almacenamiento/almacenamiento.service';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { EditarPerfilDto } from './dto/editar-perfil.dto';
import { PerfilDto } from './dto/perfil.dto';
import { PerfilService } from './perfil.service';

/**
 * CU-04. Solo cliente y administrador (root no tiene perfil). El guard
 * global ya rechazó a los administradores con registro pendiente.
 */
@Controller('usuarios/yo/perfil')
@Roles(TipoUsuario.CLIENTE, TipoUsuario.ADMINISTRADOR)
export class PerfilController {
  constructor(private readonly servicio: PerfilService) {}

  @Get()
  obtener(@UsuarioActual() actual: UsuarioAutenticado): Promise<PerfilDto> {
    return this.servicio.obtener(actual.id);
  }

  /** multipart/form-data: los campos del DTO más `imagen` opcional. */
  @Put()
  @UseInterceptors(
    FileInterceptor('imagen', {
      limits: { fileSize: TAMANO_MAXIMO_BYTES, files: 1 },
    }),
  )
  editar(
    @UsuarioActual() actual: UsuarioAutenticado,
    @Body() dto: EditarPerfilDto,
    @UploadedFile() imagen?: Express.Multer.File,
  ): Promise<PerfilDto> {
    return this.servicio.editar(actual, dto, imagen);
  }
}
