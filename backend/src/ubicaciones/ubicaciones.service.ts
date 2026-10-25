import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import {
  MENSAJE_DEPARTAMENTO_INVALIDO,
  MENSAJE_MUNICIPIO_INVALIDO,
  MENSAJE_PAIS_INVALIDO,
  PAIS_COLOMBIA,
  esCodigoDepartamentoValido,
  esCodigoMunicipioValido,
  esCodigoPaisValido,
  validarReglasLugar,
} from '../common/validaciones/lugar-nacimiento';
import { UbicacionDto } from './dto/ubicacion.dto';
import { Departamento } from './entities/departamento.entity';
import { Municipio } from './entities/municipio.entity';
import { Pais } from './entities/pais.entity';

export const MENSAJE_DEPARTAMENTO_NO_ENCONTRADO =
  'No encontramos ese departamento.';

/**
 * Orden alfabético en español. Se hace aquí y no con ORDER BY porque la
 * intercalación de la base puede ser `C` o `en_US`.
 */
const COLACION = new Intl.Collator('es');

const EXISTEN = `
  SELECT EXISTS (SELECT 1 FROM pais WHERE codigo = $1) AS pais,
         EXISTS (SELECT 1 FROM departamento WHERE codigo = $2) AS departamento,
         EXISTS (SELECT 1 FROM municipio WHERE codigo = $3 AND codigo_departamento = $2) AS municipio
`;

interface FilaExisten {
  pais: boolean;
  departamento: boolean;
  municipio: boolean;
}

@Injectable()
export class UbicacionesService {
  constructor(
    @InjectRepository(Pais) private readonly paises: Repository<Pais>,
    @InjectRepository(Departamento)
    private readonly departamentos: Repository<Departamento>,
    @InjectRepository(Municipio)
    private readonly municipios: Repository<Municipio>,
    private readonly dataSource: DataSource,
  ) {}

  async listarPaises(): Promise<UbicacionDto[]> {
    return this.ordenar(await this.paises.find());
  }

  async listarDepartamentos(): Promise<UbicacionDto[]> {
    return this.ordenar(await this.departamentos.find());
  }

  /** @throws ErrorApi 404 si el departamento no existe. */
  async listarMunicipios(codigoDepartamento: string): Promise<UbicacionDto[]> {
    const existe = await this.departamentos.existsBy({
      codigo: codigoDepartamento,
    });
    if (!existe) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_DEPARTAMENTO_NO_ENCONTRADO,
      );
    }
    return this.ordenar(await this.municipios.findBy({ codigoDepartamento }));
  }

  /**
   * Valida el lugar de nacimiento: formato y reglas cruzadas, y que los
   * códigos existan (el municipio, dentro del departamento elegido).
   * @throws ErrorApi 400 VALIDACION con todos los campos que fallan.
   */
  async validarLugarNacimiento(
    pais?: string | null,
    departamento?: string | null,
    municipio?: string | null,
  ): Promise<void> {
    const errores = validarReglasLugar({ pais, departamento, municipio });
    const conError = new Set(errores.map((e) => e.campo));

    // Solo se consultan los códigos con formato correcto y que aplican.
    const consultaPais =
      !conError.has('paisNacimiento') && esCodigoPaisValido(pais) ? pais : null;
    const esColombia = consultaPais === PAIS_COLOMBIA;
    const consultaDepartamento =
      esColombia &&
      !conError.has('departamentoNacimiento') &&
      esCodigoDepartamentoValido(departamento)
        ? departamento
        : null;
    const consultaMunicipio =
      consultaDepartamento !== null &&
      !conError.has('municipioNacimiento') &&
      esCodigoMunicipioValido(municipio)
        ? municipio
        : null;

    if (consultaPais) {
      const [existen] = await this.dataSource.query<FilaExisten[]>(EXISTEN, [
        consultaPais,
        consultaDepartamento,
        consultaMunicipio,
      ]);
      if (!existen.pais) {
        errores.push({
          campo: 'paisNacimiento',
          mensaje: MENSAJE_PAIS_INVALIDO,
        });
      }
      if (consultaDepartamento && !existen.departamento) {
        errores.push({
          campo: 'departamentoNacimiento',
          mensaje: MENSAJE_DEPARTAMENTO_INVALIDO,
        });
      }
      if (consultaMunicipio && !existen.municipio) {
        errores.push({
          campo: 'municipioNacimiento',
          mensaje: MENSAJE_MUNICIPIO_INVALIDO,
        });
      }
    }

    if (errores.length > 0) {
      throw new ErrorApi(
        400,
        CODIGOS_ERROR.VALIDACION,
        MENSAJE_VALIDACION,
        errores,
      );
    }
  }

  private ordenar(filas: { codigo: string; nombre: string }[]): UbicacionDto[] {
    return filas
      .map(({ codigo, nombre }) => ({ codigo, nombre }))
      .sort((a, b) => COLACION.compare(a.nombre, b.nombre));
  }
}
