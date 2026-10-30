import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { TAMANO_MAXIMO_BYTES } from '../almacenamiento/almacenamiento.service';
import { Roles } from '../auth/decoradores/roles.decorator';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CalcularVueloDto, CalculoVueloDto } from './dto/calcular-vuelo.dto';
import { ProgramarVueloDto } from './dto/programar-vuelo.dto';
import { VueloProgramadoDto } from './dto/vuelo-programado.dto';
import { ListarVuelosDto } from './dto/listar-vuelos.dto';
import { PaginaVuelosDto } from './dto/pagina-vuelos.dto';
import { ListaVuelosService } from './lista-vuelos.service';
import { ProgramacionService } from './programacion.service';
import { SoloMultipartGuard } from './solo-multipart.guard';

/**
 * Vuelos para el administrador ACTIVO (HU-9). El guard global ya dejó fuera a
 * quien no tiene sesión (401) y a los pendientes (403); aquí solo el rol.
 */
@Controller('admin/vuelos')
@Roles(TipoUsuario.ADMINISTRADOR)
export class VuelosAdminController {
  constructor(
    private readonly programacion: ProgramacionService,
    private readonly lista: ListaVuelosService,
  ) {}

  /** Lista de U7: filtros, 10 por página, por salida ascendente. */
  @Get()
  listar(@Query() consulta: ListarVuelosDto): Promise<PaginaVuelosDto> {
    return this.lista.listar(consulta);
  }

  @Get('calculo')
  calcular(@Query() consulta: CalcularVueloDto): Promise<CalculoVueloDto> {
    return this.programacion.calcular(consulta);
  }

  /** multipart/form-data: los campos del DTO más `imagen` opcional. */
  @Post()
  @UseGuards(SoloMultipartGuard)
  @UseInterceptors(
    FileInterceptor('imagen', {
      limits: { fileSize: TAMANO_MAXIMO_BYTES, files: 1 },
    }),
  )
  programar(
    @Body() dto: ProgramarVueloDto,
    @UploadedFile() imagen?: Express.Multer.File,
  ): Promise<VueloProgramadoDto> {
    return this.programacion.programar(dto, imagen);
  }
}
