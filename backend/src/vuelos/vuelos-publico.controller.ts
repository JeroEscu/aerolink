import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { IdentidadOpcional } from '../auth/decoradores/identidad-opcional.decorator';
import { Publico } from '../auth/decoradores/publico.decorator';
import { UsuarioActual } from '../auth/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { BusquedaVuelosService } from './busqueda-vuelos.service';
import { LIMITE_BUSQUEDA_POR_MINUTO } from './constantes-vuelos';
import { BuscarVuelosDto } from './dto/buscar-vuelos.dto';
import { PaginaBusquedaDto } from './dto/pagina-busqueda.dto';
import { FichaVueloDto } from './dto/ficha-vuelo.dto';
import { VueloDestacadoDto } from './dto/vuelo-destacado.dto';
import { VuelosPublicoService } from './vuelos-publico.service';

/** Consultas públicas de vuelos: las usan el inicio y la ficha, con cualquier rol o sin sesión. */
@Controller('vuelos')
@Publico()
export class VuelosPublicoController {
  constructor(
    private readonly servicio: VuelosPublicoService,
    private readonly busqueda: BusquedaVuelosService,
  ) {}

  /**
   * Búsqueda pública (CU-16, U5): sin sesión o con cualquier rol. Con un
   * cliente ACTIVO identificado, se guarda la búsqueda (U6). Nunca responde
   * 401 ni 403; el límite es de 60 solicitudes por minuto por IP.
   */
  @Get()
  @IdentidadOpcional()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: LIMITE_BUSQUEDA_POR_MINUTO, ttl: 60000 } })
  buscar(
    @Query() consulta: BuscarVuelosDto,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ): Promise<PaginaBusquedaDto> {
    return this.busqueda.buscar(consulta, usuario);
  }

  /** Declarada antes de `:codigo` para que «destacados» no se tome como código. */
  @Get('destacados')
  destacados(): Promise<VueloDestacadoDto[]> {
    return this.servicio.destacados();
  }

  @Get(':codigo')
  ficha(@Param('codigo') codigo: string): Promise<FichaVueloDto> {
    return this.servicio.ficha(codigo);
  }
}
