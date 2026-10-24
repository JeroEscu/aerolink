import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { Cumple } from '../../common/validaciones/cumple';
import {
  MENSAJE_DIRECCION_INVALIDA,
  esDireccionValida,
} from '../../common/validaciones/datos-personales';
import {
  MENSAJE_CORREO_INVALIDO,
  esCorreoValido,
} from '../../common/validaciones/correo';
import {
  DatosRegistroDto,
  aBooleano,
  recortar,
  recortarEnMinusculas,
} from './datos-registro.dto';

/**
 * Cuerpo de POST /api/auth/registro (multipart/form-data; la `imagen` va aparte,
 * no se declara aquí). Los campos comunes están en `DatosRegistroDto`.
 */
export class RegistroDto extends DatosRegistroDto {
  /** Solo el cliente tiene dirección de facturación (CC3). */
  @Transform(recortar)
  @Cumple(esDireccionValida, MENSAJE_DIRECCION_INVALIDA)
  direccionFacturacion: string;

  @Transform(recortarEnMinusculas)
  @Cumple(esCorreoValido, MENSAJE_CORREO_INVALIDO)
  correo: string;

  /** Desmarcada por defecto. */
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean({ message: 'Indica si quieres recibir noticias (sí o no).' })
  suscritoNoticias?: boolean;
}
