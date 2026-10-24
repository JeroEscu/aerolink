import { Controller, Get, Param, PipeTransform } from '@nestjs/common';
import { Publico } from '../auth/decoradores/publico.decorator';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import { esCodigoDepartamentoValido } from '../common/validaciones/lugar-nacimiento';
import { UbicacionDto } from './dto/ubicacion.dto';
import { UbicacionesService } from './ubicaciones.service';

/** El código de departamento debe tener 2 dígitos; si no, 400 con el formato único. */
class CodigoDepartamentoPipe implements PipeTransform<string, string> {
  transform(valor: string): string {
    if (!esCodigoDepartamentoValido(valor)) {
      throw new ErrorApi(400, CODIGOS_ERROR.VALIDACION, MENSAJE_VALIDACION, [
        {
          campo: 'codigo',
          mensaje: 'El código del departamento debe tener 2 dígitos.',
        },
      ]);
    }
    return valor;
  }
}

/** Listas para el lugar de nacimiento. Públicas: el registro es anónimo. */
@Controller('ubicaciones')
@Publico()
export class UbicacionesController {
  constructor(private readonly servicio: UbicacionesService) {}

  @Get('paises')
  paises(): Promise<UbicacionDto[]> {
    return this.servicio.listarPaises();
  }

  @Get('departamentos')
  departamentos(): Promise<UbicacionDto[]> {
    return this.servicio.listarDepartamentos();
  }

  @Get('departamentos/:codigo/municipios')
  municipios(
    @Param('codigo', new CodigoDepartamentoPipe()) codigo: string,
  ): Promise<UbicacionDto[]> {
    return this.servicio.listarMunicipios(codigo);
  }
}
