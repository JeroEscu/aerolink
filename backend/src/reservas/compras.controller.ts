import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import {
  comoDescarga,
  IdTiqueteCheckin,
} from '../check-in/check-in.controller';
import { CheckInService } from '../check-in/check-in.service';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { CancelacionCompraService } from './cancelacion-compra.service';
import { ComprasService } from './compras.service';
import { CompraCanceladaDto, PaginaComprasDto } from './dto/compra.dto';
import { ListarReservasDto } from './dto/listar-reservas.dto';
import { MENSAJE_RESERVA_NO_ENCONTRADA } from './mis-viajes.service';

/** Un id que no es UUID no es de ninguna compra: 404 en español (como `/reservas/:id`). */
const IdCompra = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_RESERVA_NO_ENCONTRADA,
    ),
});

/** Compras del cliente (L4, HU-18). Solo clientes (K7). */
@Controller('compras')
@Roles(TipoUsuario.CLIENTE)
export class ComprasController {
  constructor(
    private readonly compras: ComprasService,
    private readonly cancelacion: CancelacionCompraService,
    private readonly checkIn: CheckInService,
  ) {}

  @Get()
  listar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() consulta: ListarReservasDto,
  ): Promise<PaginaComprasDto> {
    return this.compras.listar(usuario.id, consulta.pagina);
  }

  @Post(':id/cancelacion')
  @HttpCode(200)
  cancelar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', IdCompra) id: string,
  ): Promise<CompraCanceladaDto> {
    return this.cancelacion.cancelar(usuario.id, id);
  }

  /** Pasabordo de un viajero de la compra, para el comprador (HU-23, K7). */
  @Get(':id/tiquetes/:idTiquete/pasabordo')
  async pasabordo(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', IdCompra) id: string,
    @Param('idTiquete', IdTiqueteCheckin) idTiquete: string,
  ): Promise<StreamableFile> {
    return comoDescarga(
      await this.checkIn.descargarDelComprador(usuario.id, id, idTiquete),
    );
  }
}
