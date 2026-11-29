import { Transform } from 'class-transformer';
import { Cumple } from '../../common/validaciones/cumple';
import { MENSAJE_MAX_CARACTERES } from '../constantes-mensajeria';
import {
  largoEnCaracteres,
  MENSAJE_ESCRIBE_UN_MENSAJE,
  MENSAJE_MENSAJE_LARGO,
} from '../dominio/textos-mensajeria';

/** Quita los espacios de los extremos: el texto se valida y se guarda ya recortado. */
export const recortarContenido = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Cuerpo de POST /api/mensajes (CU-31): de 1 a 1000 caracteres tras recortar. */
export class EnviarMensajeDto {
  @Transform(recortarContenido)
  @Cumple(
    (valor) => typeof valor === 'string' && valor.length > 0,
    MENSAJE_ESCRIBE_UN_MENSAJE,
  )
  @Cumple(
    (valor) =>
      typeof valor !== 'string' ||
      largoEnCaracteres(valor) <= MENSAJE_MAX_CARACTERES,
    MENSAJE_MENSAJE_LARGO,
  )
  contenido: string;
}
