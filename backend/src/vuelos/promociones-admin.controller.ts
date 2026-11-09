import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Roles } from '../auth/decoradores/roles.decorator';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { codigoDeRuta } from './dominio/codigo-ruta';
import {
  CrearPromocionDto,
  PromocionCreadaDto,
} from './dto/crear-promocion.dto';
import {
  PromocionDesactivadaDto,
  PromocionesVueloDto,
} from './dto/promociones-vuelo.dto';
import { PromocionesService } from './promociones.service';

/**
 * Promociones de un vuelo para el administrador ACTIVO (HU-13). El guard global
 * ya dejó fuera a quien no tiene sesión (401) y a los pendientes (403); aquí
 * solo el rol.
 */
@Controller('admin/vuelos/:codigo/promociones')
@Roles(TipoUsuario.ADMINISTRADOR)
export class PromocionesAdminController {
  constructor(private readonly promociones: PromocionesService) {}

  /** Promociones del vuelo, su efecto y el precio vigente (HU13-V4). */
  @Get()
  obtener(@Param('codigo') codigo: string): Promise<PromocionesVueloDto> {
    return this.promociones.obtener(codigoDeRuta(codigo));
  }

  /** JSON `{ porcentaje }` (entero de 1 a 90); no lleva `version` (V7). */
  @Post()
  crear(
    @Param('codigo') codigo: string,
    @Body() dto: CrearPromocionDto,
  ): Promise<PromocionCreadaDto> {
    return this.promociones.crear(codigoDeRuta(codigo), dto.porcentaje);
  }

  /** Sin cuerpo. Una promoción desactivada no se reactiva (P2). */
  @Post(':id/desactivar')
  @HttpCode(200)
  desactivar(
    @Param('codigo') codigo: string,
    @Param('id') id: string,
  ): Promise<PromocionDesactivadaDto> {
    return this.promociones.desactivar(codigoDeRuta(codigo), id);
  }
}
