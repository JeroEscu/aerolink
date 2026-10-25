import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, ValidateIf } from 'class-validator';
import { Genero } from '../../common/enums/genero.enum';
import { Cumple } from '../../common/validaciones/cumple';
import {
  MENSAJE_APELLIDOS_INVALIDO,
  MENSAJE_DIRECCION_INVALIDA,
  MENSAJE_GENERO_OTRO_INVALIDO,
  MENSAJE_NOMBRES_INVALIDO,
  esDireccionValida,
  esGeneroOtroValido,
  esNombrePersonaValido,
} from '../../common/validaciones/datos-personales';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** En multipart todo llega como texto: "true" y "false" pasan a booleano. */
const aBooleano = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

/**
 * Cuerpo de PUT /api/usuarios/yo/perfil (multipart/form-data; la `imagen` va
 * aparte, no se declara aquí). Solo los campos editables: el documento, la
 * fecha de nacimiento, el lugar de nacimiento, el usuario y el estado no se
 * declaran, así que `forbidNonWhitelisted` los rechaza con 400. El `correo`
 * sí se declara, pero solo para rechazarlo con un mensaje que lo explique.
 */
export const MENSAJE_CORREO_FIJO = 'El correo no se puede modificar.';

export class EditarPerfilDto {
  @Transform(recortar)
  @Cumple(esNombrePersonaValido, MENSAJE_NOMBRES_INVALIDO)
  nombres: string;

  @Transform(recortar)
  @Cumple(esNombrePersonaValido, MENSAJE_APELLIDOS_INVALIDO)
  apellidos: string;

  /** Solo el cliente (y la exige); en un administrador el servicio la rechaza. */
  @IsOptional()
  @Transform(recortar)
  @Cumple(esDireccionValida, MENSAJE_DIRECCION_INVALIDA)
  direccionFacturacion?: string;

  @IsEnum(Genero, { message: 'Elige un género válido.' })
  genero: Genero;

  /** Solo se exige (y solo se guarda) cuando el género es OTRO. */
  @ValidateIf((o: EditarPerfilDto) => o.genero === Genero.OTRO)
  @Transform(recortar)
  @Cumple(esGeneroOtroValido, MENSAJE_GENERO_OTRO_INVALIDO)
  generoOtro?: string;

  /** El correo es fijo (CC2): presente, con cualquier valor, siempre es un error. */
  @IsOptional()
  @Cumple(() => false, MENSAJE_CORREO_FIJO)
  correo?: string;

  /** `true` quita la imagen actual. No puede venir junto con una `imagen`. */
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean({ message: 'Indica si quieres quitar la imagen (sí o no).' })
  quitarImagen?: boolean;

  /** Solo el cliente. Si falta, la suscripción no cambia. */
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean({ message: 'Indica si quieres recibir noticias (sí o no).' })
  suscritoNoticias?: boolean;
}
