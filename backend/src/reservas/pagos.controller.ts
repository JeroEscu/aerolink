import { Body, Controller, Post } from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CompraConfirmadaDto } from './dto/compra.dto';
import { PagarCarritoDto } from './dto/pagar-carrito.dto';
import { PagarDirectoDto } from './dto/pagar-directo.dto';
import { PagarReservasDto } from './dto/pagar-reservas.dto';
import { PagoService } from './pago.service';

/** Pagos del cliente (HU-17, CU-20, K2): una ruta por origen. Solo clientes (K7). */
@Controller('pagos')
@Roles(TipoUsuario.CLIENTE)
export class PagosController {
  constructor(private readonly pagos: PagoService) {}

  @Post('carrito')
  pagarCarrito(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: PagarCarritoDto,
  ): Promise<CompraConfirmadaDto> {
    return this.pagos.pagarCarrito(usuario.id, dto);
  }

  @Post('directo')
  pagarDirecto(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: PagarDirectoDto,
  ): Promise<CompraConfirmadaDto> {
    return this.pagos.pagarDirecto(usuario.id, dto);
  }

  @Post('reservas')
  pagarReservas(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: PagarReservasDto,
  ): Promise<CompraConfirmadaDto> {
    return this.pagos.pagarReservas(usuario.id, dto);
  }
}
