import { Controller, Get } from '@nestjs/common';
import { PermitirPendiente } from '../auth/decoradores/permitir-pendiente.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { UsuarioYoDto } from './dto/usuario-yo.dto';
import { UsuariosService } from './usuarios.service';

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly servicio: UsuariosService) {}

  @Get('yo')
  @PermitirPendiente()
  yo(@UsuarioActual() actual: UsuarioAutenticado): Promise<UsuarioYoDto> {
    return this.servicio.obtenerYo(actual.id);
  }
}
