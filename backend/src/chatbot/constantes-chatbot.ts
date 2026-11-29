import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import {
  MAX_TARJETAS_VIGENTES,
  RECARGA_MAXIMA,
  RECARGA_MINIMA,
  SALDO_MAXIMO,
} from '../finanzas/dominio/reglas-billetera';
import {
  HORAS_CANCELACION_COMPRA,
  HORAS_VIGENCIA_RESERVA,
} from '../reservas/constantes-reservas';
import { MAX_ITEMS_CARRITO } from '../reservas/dominio/reglas-carrito';
import {
  APERTURA_CHECKIN_HORAS,
  MAX_PASAJEROS,
  MAX_TIQUETES_POR_CLIENTE_Y_VUELO,
  VISIBILIDAD_HORAS,
} from '../vuelos/constantes-vuelos';

/** Caracteres máximos de un mensaje al chatbot, contados por puntos de código (CB4, DB6). */
export const CHATBOT_MAX_CARACTERES = 300;
/** Mensajes por minuto y por IP al chatbot (DB6, SEG-10). */
export const CHATBOT_MENSAJES_POR_MINUTO = 20;
/** Vuelos que muestra el chatbot en una búsqueda (CB3). */
export const CHATBOT_MAX_VUELOS = 5;

/** Cifras que el chatbot informa en sus textos. */
export interface CifrasChatbot {
  horasVigenciaReserva: number;
  horasCancelacionCompra: number;
  /** Horas antes de la salida en que cierran las ventas y el check-in. */
  visibilidadHoras: Record<TipoVuelo, number>;
  aperturaCheckinHoras: number;
  maxTiquetesPorClienteYVuelo: number;
  maxPasajeros: number;
  maxItemsCarrito: number;
  maxTarjetasVigentes: number;
  recargaMinima: number;
  recargaMaxima: number;
  saldoMaximo: number;
}

/**
 * Las cifras salen de los módulos que las definen: se importan, no se copian
 * (RV18), así un cambio de regla cambia también lo que dice el chatbot.
 */
export const CIFRAS_CHATBOT: CifrasChatbot = {
  horasVigenciaReserva: HORAS_VIGENCIA_RESERVA,
  horasCancelacionCompra: HORAS_CANCELACION_COMPRA,
  visibilidadHoras: VISIBILIDAD_HORAS,
  aperturaCheckinHoras: APERTURA_CHECKIN_HORAS,
  maxTiquetesPorClienteYVuelo: MAX_TIQUETES_POR_CLIENTE_Y_VUELO,
  maxPasajeros: MAX_PASAJEROS,
  maxItemsCarrito: MAX_ITEMS_CARRITO,
  maxTarjetasVigentes: MAX_TARJETAS_VIGENTES,
  recargaMinima: RECARGA_MINIMA,
  recargaMaxima: RECARGA_MAXIMA,
  saldoMaximo: SALDO_MAXIMO,
};
