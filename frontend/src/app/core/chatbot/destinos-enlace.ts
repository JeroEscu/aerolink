import { DestinoEnlace } from '../modelos/chatbot';
import {
  RUTA_BILLETERA,
  RUTA_BUSCAR_VUELOS,
  RUTA_CARRITO,
  RUTA_CHECK_IN,
  RUTA_INICIAR_SESION,
  RUTA_MIS_VIAJES,
  RUTA_NOTICIAS,
  RUTA_REGISTRO,
} from '../rutas';

export interface DatosDestinoEnlace {
  texto: string;
  ruta: string;
  consulta?: Record<string, string>;
  icono: string;
}

/** Destinos de las acciones `ENLACE` (plan 025 §5.4). El servidor nunca manda URL. */
export const DESTINOS_ENLACE: Record<DestinoEnlace, DatosDestinoEnlace> = {
  BUSCAR_VUELOS: { texto: 'Ir a Buscar vuelos', ruta: RUTA_BUSCAR_VUELOS, icono: 'search' },
  PROMOCIONES: {
    texto: 'Ver promociones',
    ruta: RUTA_NOTICIAS,
    consulta: { tipo: 'promociones' },
    icono: 'sell',
  },
  CARRITO: { texto: 'Ir al carrito', ruta: RUTA_CARRITO, icono: 'shopping_cart' },
  BILLETERA: { texto: 'Ir a la billetera', ruta: RUTA_BILLETERA, icono: 'account_balance_wallet' },
  MIS_VIAJES: { texto: 'Ir a Mis viajes', ruta: RUTA_MIS_VIAJES, icono: 'luggage' },
  CHECK_IN: { texto: 'Hacer check-in', ruta: RUTA_CHECK_IN, icono: 'airplane_ticket' },
  INICIAR_SESION: { texto: 'Iniciar sesión', ruta: RUTA_INICIAR_SESION, icono: 'person' },
  REGISTRARSE: { texto: 'Registrarse', ruta: RUTA_REGISTRO, icono: 'how_to_reg' },
};
