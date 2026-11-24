import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { PaginaHistorialDto } from './dto/historial.dto';
import { ListarReservasDto } from './dto/listar-reservas.dto';
import { MisViajesService } from './mis-viajes.service';

/** Historial del cliente (HU-19, L4). Solo clientes (K7). */
@Controller('historial')
@Roles(TipoUsuario.CLIENTE)
export class HistorialController {
  constructor(private readonly misViajes: MisViajesService) {}

  @Get()
  listar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() consulta: ListarReservasDto,
  ): Promise<PaginaHistorialDto> {
    return this.misViajes.listarHistorial(usuario.id, consulta.pagina);
  }
}
