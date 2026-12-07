import { Transform, Type } from 'class-transformer';
import { IsOptional, ValidateNested } from 'class-validator';
import { Cumple } from '../../common/validaciones/cumple';
import {
  esIdCiudad,
  MENSAJE_ID_CIUDAD,
} from '../../vuelos/dto/validaciones-vuelo';
import { CHATBOT_MAX_CARACTERES } from '../constantes-chatbot';
import { BOTONES_CHATBOT, type BotonChatbot } from '../dominio/temas';
import { CUALQUIERA, type PasoBusqueda } from './respuesta-chatbot.dto';

export const MENSAJE_TEXTO_VACIO = 'Escribe un mensaje antes de enviar.';
export const MENSAJE_TEXTO_LARGO = `El mensaje no puede pasar de ${CHATBOT_MAX_CARACTERES} caracteres.`;
export const MENSAJE_UNO_SOLO =
  'Envía exactamente uno entre boton, texto y omitirFecha.';
export const MENSAJE_BOTON_NO_VALIDO = 'El botón no es válido.';
export const MENSAJE_OMITIR_FECHA_NO_VALIDO =
  'El valor de omitirFecha solo puede ser true.';
export const MENSAJE_PASO_NO_VALIDO = 'El paso de la búsqueda no es válido.';
export const MENSAJE_FALTA_CIUDAD = 'Falta la ciudad que exige este paso.';

const PASOS: readonly PasoBusqueda[] = ['ORIGEN', 'DESTINO', 'FECHA'];

/** Cuenta caracteres por puntos de código, como la interfaz (un emoji vale 1). */
const largo = (texto: string): number => [...texto].length;

/** Quita los espacios de los extremos: el texto se valida y se interpreta ya recortado. */
const recortar = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Cuántos de `boton`, `texto` y `omitirFecha` llegan (los tres son excluyentes).
 * `undefined` es ausente; cualquier otro valor cuenta, aunque no sea válido.
 */
function cuantosLlegan(dto: MensajeChatbotDto): number {
  return [dto.boton, dto.texto, dto.omitirFecha].filter((v) => v !== undefined)
    .length;
}

const esCiudadOCualquiera = (valor: unknown): boolean =>
  valor === CUALQUIERA || esIdCiudad(valor);

/** Contexto de la búsqueda guiada que guarda el navegador (CB4). */
export class BusquedaContextoDto {
  @Cumple(
    (valor) => PASOS.includes(valor as PasoBusqueda),
    MENSAJE_PASO_NO_VALIDO,
  )
  paso: PasoBusqueda;

  /** UUID de ciudad o `CUALQUIERA`; obligatorio en los pasos DESTINO y FECHA. */
  @Cumple(
    (valor, args) => {
      const { paso } = args.object as BusquedaContextoDto;
      return valor === undefined
        ? paso !== 'DESTINO' && paso !== 'FECHA'
        : esCiudadOCualquiera(valor);
    },
    (args) =>
      args.value === undefined ? MENSAJE_FALTA_CIUDAD : MENSAJE_ID_CIUDAD,
  )
  origen?: string;

  /** UUID de ciudad o `CUALQUIERA`; obligatorio en el paso FECHA. */
  @Cumple(
    (valor, args) => {
      const { paso } = args.object as BusquedaContextoDto;
      return valor === undefined
        ? paso !== 'FECHA'
        : esCiudadOCualquiera(valor);
    },
    (args) =>
      args.value === undefined ? MENSAJE_FALTA_CIUDAD : MENSAJE_ID_CIUDAD,
  )
  destino?: string;
}

/**
 * Cuerpo de POST /api/chatbot/mensajes (CU-29): exactamente uno entre un botón,
 * un texto (de 1 a 300 puntos de código tras recortar) y «Omitir fecha», más el
 * contexto de la búsqueda si hay una en curso.
 */
export class MensajeChatbotDto {
  @Cumple(
    (valor) =>
      valor === undefined || BOTONES_CHATBOT.includes(valor as BotonChatbot),
    MENSAJE_BOTON_NO_VALIDO,
  )
  @Cumple((_valor, args) => cuantosLlegan(args.object) === 1, MENSAJE_UNO_SOLO)
  boton?: BotonChatbot;

  @Transform(recortar)
  @Cumple(
    (valor) =>
      valor === undefined || (typeof valor === 'string' && valor.length > 0),
    MENSAJE_TEXTO_VACIO,
  )
  @Cumple(
    (valor) =>
      typeof valor !== 'string' || largo(valor) <= CHATBOT_MAX_CARACTERES,
    MENSAJE_TEXTO_LARGO,
  )
  texto?: string;

  @Cumple(
    (valor) => valor === undefined || valor === true,
    MENSAJE_OMITIR_FECHA_NO_VALIDO,
  )
  omitirFecha?: true;

  @IsOptional()
  @ValidateNested()
  @Type(() => BusquedaContextoDto)
  busqueda?: BusquedaContextoDto;
}
