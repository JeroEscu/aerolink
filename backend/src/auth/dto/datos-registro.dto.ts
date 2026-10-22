import { Transform } from 'class-transformer';
import { Equals, IsEnum, ValidateIf } from 'class-validator';
import { Genero } from '../../common/enums/genero.enum';
import { TipoDocumento } from '../../common/enums/tipo-documento.enum';
import { Cumple } from '../../common/validaciones/cumple';
import {
  MENSAJE_CONTRASENA_INVALIDA,
  esContrasenaValida,
} from '../../common/validaciones/contrasena';
import {
  MENSAJE_APELLIDOS_INVALIDO,
  MENSAJE_DIRECCION_INVALIDA,
  MENSAJE_GENERO_OTRO_INVALIDO,
  MENSAJE_LUGAR_INVALIDO,
  MENSAJE_NOMBRES_INVALIDO,
  esDireccionValida,
  esGeneroOtroValido,
  esLugarNacimientoValido,
  esNombrePersonaValido,
} from '../../common/validaciones/datos-personales';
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

  @Transform(recortar)
  @Cumple(esLugarNacimientoValido, MENSAJE_LUGAR_INVALIDO)
  lugarNacimiento: string;

  @Transform(recortar)
  @Cumple(esDireccionValida, MENSAJE_DIRECCION_INVALIDA)
  direccionFacturacion: string;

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
