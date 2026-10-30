import { Controller, Get, Param } from '@nestjs/common';
import { Publico } from '../auth/decoradores/publico.decorator';
import { FichaVueloDto } from './dto/ficha-vuelo.dto';
import { VueloDestacadoDto } from './dto/vuelo-destacado.dto';
import { VuelosPublicoService } from './vuelos-publico.service';

/** Consultas públicas de vuelos: las usan el inicio y la ficha, con cualquier rol o sin sesión. */
@Controller('vuelos')
@Publico()
export class VuelosPublicoController {
  constructor(private readonly servicio: VuelosPublicoService) {}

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
