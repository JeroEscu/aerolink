import { Controller, Get } from '@nestjs/common';
import { Publico } from '../auth/decoradores/publico.decorator';
import { CiudadesService } from './ciudades.service';
import { CiudadDto, ImagenGenericaDto } from './dto/ciudad.dto';

/** Catálogo de ciudades. Público: lo usan el buscador y el inicio. */
@Controller('ciudades')
@Publico()
export class CiudadesController {
  constructor(private readonly servicio: CiudadesService) {}

  @Get()
  listar(): Promise<CiudadDto[]> {
    return this.servicio.listar();
  }

  @Get('imagen-generica')
  imagenGenerica(): ImagenGenericaDto {
    return this.servicio.imagenGenerica();
  }
}
