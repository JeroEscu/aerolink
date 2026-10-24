import { Transform } from 'class-transformer';
import { Equals, IsEnum, IsOptional, ValidateIf } from 'class-validator';
import { Genero } from '../../common/enums/genero.enum';
import { TipoDocumento } from '../../common/enums/tipo-documento.enum';
import { Cumple } from '../../common/validaciones/cumple';
import {
  MENSAJE_CONTRASENA_INVALIDA,
  esContrasenaValida,
} from '../../common/validaciones/contrasena';
import {
  MENSAJE_APELLIDOS_INVALIDO,
  MENSAJE_GENERO_OTRO_INVALIDO,
  MENSAJE_NOMBRES_INVALIDO,
  esGeneroOtroValido,
  esNombrePersonaValido,
} from '../../common/validaciones/datos-personales';
import {
  MENSAJE_DEPARTAMENTO_INVALIDO,
  MENSAJE_MUNICIPIO_INVALIDO,
  MENSAJE_PAIS_INVALIDO,
  esCodigoDepartamentoValido,
  esCodigoMunicipioValido,
  esCodigoPaisValido,
} from '../../common/validaciones/lugar-nacimiento';
import {
  esDocumentoValido,
  mensajeDocumentoInvalido,
  normalizarDocumento,
} from '../../common/validaciones/documento';
import {
  MENSAJE_FECHA_NACIMIENTO_INVALIDA,
  esFechaNacimientoValida,
} from '../../common/validaciones/fecha-nacimiento';
import {
  MENSAJE_USUARIO_INVALIDO,
  esUsuarioReservado,
  esUsuarioValido,
} from '../../common/validaciones/usuario';

export const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const recortarEnMinusculas = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** Un texto vacío cuenta como ausente (los formularios envían campos vacíos). */
export const vacioAAusente = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === ''
    ? undefined
    : recortar({ value });

/** El país se escribe en mayúsculas (código ISO alfa-2). */
export const recortarEnMayusculas = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/** En multipart todo llega como texto: "true" y "false" pasan a booleano. */
export const aBooleano = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

/**
 * Campos comunes del registro del cliente (CU-01) y de completar el registro
 * del administrador (CU-07). Normaliza antes de validar.
 */
export class DatosRegistroDto {
  @IsEnum(TipoDocumento, { message: 'Elige un tipo de documento válido.' })
  tipoDocumento: TipoDocumento;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizarDocumento(value) : value,
  )
  @Cumple(
    (valor, args) =>
      esDocumentoValido((args.object as DatosRegistroDto).tipoDocumento, valor),
    (args) =>
      mensajeDocumentoInvalido((args.object as DatosRegistroDto).tipoDocumento),
  )
  dni: string;

  @Transform(recortar)
  @Cumple(esNombrePersonaValido, MENSAJE_NOMBRES_INVALIDO)
  nombres: string;

  @Transform(recortar)
  @Cumple(esNombrePersonaValido, MENSAJE_APELLIDOS_INVALIDO)
  apellidos: string;

  @Transform(recortar)
  @Cumple(
    (valor) => esFechaNacimientoValida(valor),
    MENSAJE_FECHA_NACIMIENTO_INVALIDA,
  )
  fechaNacimiento: string;

  /** Lugar de nacimiento (CC1): país ISO alfa-2; Colombia exige departamento y municipio (los revisa UbicacionesService). */
  @Transform(recortarEnMayusculas)
  @Cumple(esCodigoPaisValido, MENSAJE_PAIS_INVALIDO)
  paisNacimiento: string;

  @IsOptional()
  @Transform(vacioAAusente)
  @Cumple(esCodigoDepartamentoValido, MENSAJE_DEPARTAMENTO_INVALIDO)
  departamentoNacimiento?: string;

  @IsOptional()
  @Transform(vacioAAusente)
  @Cumple(esCodigoMunicipioValido, MENSAJE_MUNICIPIO_INVALIDO)
  municipioNacimiento?: string;

  @IsEnum(Genero, { message: 'Elige un género válido.' })
  genero: Genero;

  /** Solo se exige (y solo se guarda) cuando el género es OTRO. */
  @ValidateIf((o: DatosRegistroDto) => o.genero === Genero.OTRO)
  @Transform(recortar)
  @Cumple(esGeneroOtroValido, MENSAJE_GENERO_OTRO_INVALIDO)
  generoOtro?: string;

  @Transform(recortarEnMinusculas)
  @Cumple(
    (valor) => esUsuarioValido(valor) && !esUsuarioReservado(valor as string),
    (args) =>
      typeof args.value === 'string' && esUsuarioValido(args.value)
        ? 'Ese usuario no está permitido. Elige otro.'
        : MENSAJE_USUARIO_INVALIDO,
  )
  usuario: string;

  @Cumple(esContrasenaValida, MENSAJE_CONTRASENA_INVALIDA)
  contrasena: string;

  /** RNF-12: obligatoria. */
  @Transform(aBooleano)
  @Equals(true, {
    message: 'Debes aceptar el tratamiento de tus datos personales.',
  })
  aceptaTratamientoDatos: boolean;
}
