import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { CarritoService, MENSAJE_ITEM_NO_ENCONTRADO } from './carrito.service';
import { AgregarCarritoDto } from './dto/agregar-carrito.dto';
import { CambiarItemDto } from './dto/cambiar-item.dto';
import {
  CantidadCarritoDto,
  CarritoDto,
  ContinuacionCarritoDto,
  ItemCarritoDto,
} from './dto/carrito.dto';
import { ContinuarCarritoDto } from './dto/continuar-carrito.dto';
import { ReservasCreadasDto } from './dto/reserva.dto';
import { ReservarCarritoDto } from './dto/reservar-carrito.dto';

/** Un id que no es UUID no es de ningún ítem: 404 en español. */
const IdItem = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ErrorApi(404, CODIGOS_ERROR.NO_ENCONTRADO, MENSAJE_ITEM_NO_ENCONTRADO),
});

/** Carrito del cliente (HU-17, CU-20, K1). Solo clientes (K7). */
@Controller('carrito')
@Roles(TipoUsuario.CLIENTE)
export class CarritoController {
  constructor(private readonly carrito: CarritoService) {}

  @Post('items')
  agregar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: AgregarCarritoDto,
  ): Promise<CantidadCarritoDto> {
    return this.carrito.agregar(usuario.id, dto);
  }

  @Get('cantidad')
  cantidad(
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<CantidadCarritoDto> {
    return this.carrito.cantidad(usuario.id);
  }

  @Get()
  ver(@UsuarioActual() usuario: UsuarioAutenticado): Promise<CarritoDto> {
    return this.carrito.ver(usuario.id);
  }

  @Patch('items/:id')
  cambiar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', IdItem) id: string,
    @Body() dto: CambiarItemDto,
  ): Promise<ItemCarritoDto> {
    return this.carrito.cambiar(usuario.id, id, dto);
  }

  @Delete('items/:id')
  @HttpCode(204)
  quitar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', IdItem) id: string,
  ): Promise<void> {
    return this.carrito.quitar(usuario.id, id);
  }

  @Delete()
  @HttpCode(204)
  vaciar(@UsuarioActual() usuario: UsuarioAutenticado): Promise<void> {
    return this.carrito.vaciar(usuario.id);
  }

  @Post('continuacion')
  @HttpCode(200)
  continuar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: ContinuarCarritoDto,
  ): Promise<ContinuacionCarritoDto> {
    return this.carrito.continuar(usuario.id, dto);
  }

  @Post('reservas')
  reservar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: ReservarCarritoDto,
  ): Promise<ReservasCreadasDto> {
    return this.carrito.reservar(usuario.id, dto);
  }
}
