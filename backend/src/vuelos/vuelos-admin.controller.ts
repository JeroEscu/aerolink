import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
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
import { CancelacionVueloService } from './cancelacion-vuelo.service';
import { codigoDeRuta } from './dominio/codigo-ruta';
import { CancelarVueloDto, VueloCanceladoDto } from './dto/cancelar-vuelo.dto';
import { VentasVueloDto } from './dto/ventas-vuelo.dto';
import {
  ConfirmarFuerzaMayorDto,
  PantallaFuerzaMayorDto,
  ResultadoFuerzaMayorDto,
} from './dto/fuerza-mayor.dto';
import { FuerzaMayorService } from './fuerza-mayor.service';
import { EdicionVueloService } from './edicion-vuelo.service';
import { EditarVueloDto } from './dto/editar-vuelo.dto';
import { VueloEdicionDto } from './dto/vuelo-edicion.dto';
import { VueloEditadoDto } from './dto/vuelo-editado.dto';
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
    private readonly edicion: EdicionVueloService,
    private readonly cancelacion: CancelacionVueloService,
    private readonly fuerzaMayor: FuerzaMayorService,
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

  /** Datos de la pantalla de edición (HU-10). Después de las rutas fijas. */
  @Get(':codigo')
  obtener(@Param('codigo') codigo: string): Promise<VueloEdicionDto> {
    return this.edicion.obtener(codigoDeRuta(codigo));
  }

  /** multipart/form-data: campos de `EditarVueloDto` más `imagen` opcional. */
  @Patch(':codigo')
  @UseGuards(SoloMultipartGuard)
  @UseInterceptors(
    FileInterceptor('imagen', {
      limits: { fileSize: TAMANO_MAXIMO_BYTES, files: 1 },
    }),
  )
  editar(
    @Param('codigo') codigo: string,
    @Body() dto: EditarVueloDto,
    @UploadedFile() imagen?: Express.Multer.File,
  ): Promise<VueloEditadoDto> {
    return this.edicion.editar(codigoDeRuta(codigo), dto, imagen);
  }

  /** Conteos de ventas para el diálogo de fuerza mayor (HU11-V2). */
  @Get(':codigo/ventas')
  ventas(@Param('codigo') codigo: string): Promise<VentasVueloDto> {
    return this.cancelacion.ventas(codigoDeRuta(codigo));
  }

  /** Cancela un vuelo sin ventas (HU-11). JSON `{ version }`. */
  @Post(':codigo/cancelar')
  @HttpCode(200)
  cancelar(
    @Param('codigo') codigo: string,
    @Body() dto: CancelarVueloDto,
  ): Promise<VueloCanceladoDto> {
    return this.cancelacion.cancelar(codigoDeRuta(codigo), dto.version);
  }

  /** Datos de la pantalla de cancelación por fuerza mayor (HU-12). */
  @Get(':codigo/fuerza-mayor')
  pantallaFuerzaMayor(
    @Param('codigo') codigo: string,
  ): Promise<PantallaFuerzaMayorDto> {
    return this.fuerzaMayor.obtener(codigoDeRuta(codigo));
  }

  /** Cancela el vuelo y aplica el lote de resoluciones (HU-12). JSON. */
  @Post(':codigo/fuerza-mayor')
  @HttpCode(200)
  confirmarFuerzaMayor(
    @Param('codigo') codigo: string,
    @Body() dto: ConfirmarFuerzaMayorDto,
  ): Promise<ResultadoFuerzaMayorDto> {
    return this.fuerzaMayor.confirmar(codigoDeRuta(codigo), dto);
  }
}
