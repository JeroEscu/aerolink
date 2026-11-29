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
import {
  CHATBOT_MAX_CARACTERES,
  CHATBOT_MAX_VUELOS,
  CHATBOT_MENSAJES_POR_MINUTO,
  CIFRAS_CHATBOT,
} from './constantes-chatbot';

describe('constantes del chatbot', () => {
  it('fija los límites propios', () => {
    expect(CHATBOT_MAX_CARACTERES).toBe(300);
    expect(CHATBOT_MENSAJES_POR_MINUTO).toBe(20);
    expect(CHATBOT_MAX_VUELOS).toBe(5);
  });

  it('CIFRAS_CHATBOT reexporta los valores de los módulos de origen, sin redefinirlos', () => {
    expect(CIFRAS_CHATBOT.horasVigenciaReserva).toBe(HORAS_VIGENCIA_RESERVA);
    expect(CIFRAS_CHATBOT.horasCancelacionCompra).toBe(
      HORAS_CANCELACION_COMPRA,
    );
    expect(CIFRAS_CHATBOT.visibilidadHoras).toBe(VISIBILIDAD_HORAS);
    expect(CIFRAS_CHATBOT.aperturaCheckinHoras).toBe(APERTURA_CHECKIN_HORAS);
    expect(CIFRAS_CHATBOT.maxTiquetesPorClienteYVuelo).toBe(
      MAX_TIQUETES_POR_CLIENTE_Y_VUELO,
    );
    expect(CIFRAS_CHATBOT.maxPasajeros).toBe(MAX_PASAJEROS);
    expect(CIFRAS_CHATBOT.maxItemsCarrito).toBe(MAX_ITEMS_CARRITO);
    expect(CIFRAS_CHATBOT.maxTarjetasVigentes).toBe(MAX_TARJETAS_VIGENTES);
    expect(CIFRAS_CHATBOT.recargaMinima).toBe(RECARGA_MINIMA);
    expect(CIFRAS_CHATBOT.recargaMaxima).toBe(RECARGA_MAXIMA);
    expect(CIFRAS_CHATBOT.saldoMaximo).toBe(SALDO_MAXIMO);
  });

  it('los valores vigentes son los que el plan informa', () => {
    expect(CIFRAS_CHATBOT).toEqual({
      horasVigenciaReserva: 24,
      horasCancelacionCompra: 1,
      visibilidadHoras: {
        [TipoVuelo.NACIONAL]: 1,
        [TipoVuelo.INTERNACIONAL]: 3,
      },
      aperturaCheckinHoras: 24,
      maxTiquetesPorClienteYVuelo: 5,
      maxPasajeros: 5,
      maxItemsCarrito: 10,
      maxTarjetasVigentes: 5,
      recargaMinima: 10_000,
      recargaMaxima: 50_000_000,
      saldoMaximo: 999_999_999,
    });
  });
});
