import { Transform } from 'class-transformer';
import { IsEnum, ValidateIf } from 'class-validator';
import { Genero } from '../../common/enums/genero.enum';
import { TipoDocumento } from '../../common/enums/tipo-documento.enum';
import { Cumple } from '../../common/validaciones/cumple';
import {
  MENSAJE_CORREO_INVALIDO,
  esCorreoValido,
} from '../../common/validaciones/correo';
import {
  MENSAJE_APELLIDOS_INVALIDO,
  MENSAJE_GENERO_OTRO_INVALIDO,
  MENSAJE_NOMBRES_INVALIDO,
  esGeneroOtroValido,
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

export const MENSAJE_TELEFONO =
  'El teléfono debe tener de 7 a 15 dígitos, con un + opcional al inicio.';
export const MENSAJE_TELEFONO_CONTACTO =
  'El teléfono del contacto debe tener de 7 a 15 dígitos, con un + opcional al inicio.';
export const MENSAJE_NOMBRE_CONTACTO =
  'El nombre del contacto debe tener de 1 a 120 caracteres.';

const TELEFONO = /^\+?[0-9]{7,15}$/;
const CONTROL = /\p{Cc}/u;

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const recortarEnMinusculas = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const esTelefono = (v: unknown): boolean =>
  typeof v === 'string' && TELEFONO.test(v);

const esNombreContacto = (v: unknown): boolean => {
  if (typeof v !== 'string' || CONTROL.test(v)) {
    return false;
  }
  const largo = [...v].length;
  return largo >= 1 && largo <= 120;
};

/**
 * Un viajero del formulario de reserva (R2, B3, X13). Todos los campos son
 * obligatorios; el documento se guarda normalizado (mayúsculas, sin espacios ni
 * guiones).
 */
export class ViajeroDto {
  @IsEnum(TipoDocumento, { message: 'Elige un tipo de documento válido.' })
  tipoDocumento: TipoDocumento;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizarDocumento(value) : value,
  )
  @Cumple(
    (valor, args) => {
      const tipo = (args.object as ViajeroDto).tipoDocumento;
      // Con un tipo inválido solo sale el error del tipo.
      return (
        !Object.values(TipoDocumento).includes(tipo) ||
        esDocumentoValido(tipo, valor)
      );
    },
    (args) =>
      mensajeDocumentoInvalido((args.object as ViajeroDto).tipoDocumento),
  )
  documento: string;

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

  @IsEnum(Genero, { message: 'Elige un género válido.' })
  genero: Genero;

  /** Solo se exige (y solo se guarda) cuando el género es OTRO. */
  @ValidateIf((o: ViajeroDto) => o.genero === Genero.OTRO)
  @Transform(recortar)
  @Cumple(esGeneroOtroValido, MENSAJE_GENERO_OTRO_INVALIDO)
  generoOtro?: string;

  @Transform(recortar)
  @Cumple(esTelefono, MENSAJE_TELEFONO)
  telefono: string;

  @Transform(recortarEnMinusculas)
  @Cumple(esCorreoValido, MENSAJE_CORREO_INVALIDO)
  correo: string;

  @Transform(recortar)
  @Cumple(esNombreContacto, MENSAJE_NOMBRE_CONTACTO)
  nombreContacto: string;

  @Transform(recortar)
  @Cumple(esTelefono, MENSAJE_TELEFONO_CONTACTO)
  telefonoContacto: string;
}
