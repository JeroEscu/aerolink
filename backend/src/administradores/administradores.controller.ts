import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import {
  AdministradoresService,
  MENSAJE_NO_ENCONTRADO,
} from './administradores.service';
import {
  AdministradorDto,
  MensajeAdministradorDto,
} from './dto/administrador.dto';
import { ListarAdministradoresDto } from './dto/listar-administradores.dto';
import { PaginaAdministradoresDto } from './dto/pagina-administradores.dto';
import { CrearAdministradorDto } from './dto/crear-administrador.dto';

/** Un id que no es UUID no puede ser de un administrador: 404 en español, no 400 en inglés. */
const IdAdministrador = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ErrorApi(404, CODIGOS_ERROR.NO_ENCONTRADO, MENSAJE_NO_ENCONTRADO),
});

/**
 * Administración de administradores (CU-06 a CU-08). Solo root (RF-35): el
 * guard global ya dejó fuera a quien no tiene sesión y a los pendientes.
 */
@Controller('administradores')
@Roles(TipoUsuario.ROOT)
export class AdministradoresController {
  constructor(private readonly servicio: AdministradoresService) {}

  @Post()
  crear(@Body() dto: CrearAdministradorDto): Promise<AdministradorDto> {
    return this.servicio.crear(dto.correo);
  }

  @HttpCode(200)
  @Post(':id/reenviar-clave')
  reenviarClave(
    @Param('id', IdAdministrador) id: string,
  ): Promise<MensajeAdministradorDto> {
    return this.servicio.reenviarClave(id);
  }

  @Get()
  listar(
    @Query() consulta: ListarAdministradoresDto,
  ): Promise<PaginaAdministradoresDto> {
    return this.servicio.listar(consulta);
  }

  @HttpCode(200)
  @Post(':id/desactivar')
  desactivar(
    @Param('id', IdAdministrador) id: string,
  ): Promise<AdministradorDto> {
    return this.servicio.desactivar(id);
  }

  @HttpCode(200)
  @Post(':id/reactivar')
  reactivar(
    @Param('id', IdAdministrador) id: string,
  ): Promise<AdministradorDto> {
    return this.servicio.reactivar(id);
  }

  @HttpCode(204)
  @Delete(':id')
  eliminar(@Param('id', IdAdministrador) id: string): Promise<void> {
    return this.servicio.eliminar(id);
  }
}
