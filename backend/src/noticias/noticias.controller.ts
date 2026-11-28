import { Controller, Get, Query } from '@nestjs/common';
import { Publico } from '../auth/decoradores/publico.decorator';
import { ListarNoticiasDto } from './dto/listar-noticias.dto';
import { PaginaNoticiasDto } from './dto/pagina-noticias.dto';
import { NoticiasService } from './noticias.service';

/** Noticias vigentes (CU-28). Públicas: todos los roles y los visitantes ven lo mismo (P6). */
@Controller('noticias')
@Publico()
export class NoticiasController {
  constructor(private readonly servicio: NoticiasService) {}

  @Get()
  listar(@Query() consulta: ListarNoticiasDto): Promise<PaginaNoticiasDto> {
    return this.servicio.listar(consulta.pagina ?? 1, consulta.tipo);
  }
}
