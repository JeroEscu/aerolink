import { Transform } from 'class-transformer';
import { Cumple } from '../../common/validaciones/cumple';
import {
  MENSAJE_ADMINISTRADOR_MENOR_DE_EDAD,
  MENSAJE_FECHA_NACIMIENTO_INVALIDA,
  esFechaNacimientoValida,
  esMayorDeEdad,
} from '../../common/validaciones/fecha-nacimiento';
import { DatosRegistroDto, recortar } from './datos-registro.dto';

/**
 * Cuerpo de POST /api/auth/completar-registro (CU-07, multipart/form-data;
 * la `imagen` va aparte). Sin `correo` ni `suscritoNoticias`: con
 * `forbidNonWhitelisted` se rechazan. Un solo campo de contraseña.
 * Exige 18 años cumplidos (R27); el registro del cliente no.
 */
export class CompletarRegistroDto extends DatosRegistroDto {}

// class-validator descarta las reglas heredadas de una propiedad que la
// subclase vuelve a decorar, así que se repiten las de `DatosRegistroDto` y se
// suma la de edad. El campo no se redeclara: `DatosRegistroDto`, que comparte
// el cliente, no cambia.
const campo = CompletarRegistroDto.prototype;
Transform(recortar)(campo, 'fechaNacimiento');
Cumple(
  (valor) => esFechaNacimientoValida(valor),
  MENSAJE_FECHA_NACIMIENTO_INVALIDA,
)(campo, 'fechaNacimiento');
Cumple((valor) => esMayorDeEdad(valor), MENSAJE_ADMINISTRADOR_MENOR_DE_EDAD)(
  campo,
  'fechaNacimiento',
);
