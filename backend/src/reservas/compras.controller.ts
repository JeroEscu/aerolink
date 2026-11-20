import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { ComprasService } from './compras.service';
import { PaginaComprasDto } from './dto/compra.dto';
import { ListarReservasDto } from './dto/listar-reservas.dto';

/** Compras del cliente (L4). Solo clientes (K7). */
@Controller('compras')
@Roles(TipoUsuario.CLIENTE)
export class ComprasController {
  constructor(private readonly compras: ComprasService) {}

  @Get()
  listar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() consulta: ListarReservasDto,
  ): Promise<PaginaComprasDto> {
    return this.compras.listar(usuario.id, consulta.pagina);
  }
}
