import { DestinoEnlace } from '../modelos/chatbot';
import { DESTINOS_ENLACE } from './destinos-enlace';

describe('DESTINOS_ENLACE', () => {
  it.each<[DestinoEnlace, string, string, string]>([
    ['BUSCAR_VUELOS', 'Ir a Buscar vuelos', '/vuelos', 'search'],
    ['PROMOCIONES', 'Ver promociones', '/noticias', 'sell'],
    ['CARRITO', 'Ir al carrito', '/carrito', 'shopping_cart'],
    ['BILLETERA', 'Ir a la billetera', '/billetera', 'account_balance_wallet'],
    ['MIS_VIAJES', 'Ir a Mis viajes', '/mis-viajes', 'luggage'],
    ['CHECK_IN', 'Hacer check-in', '/check-in', 'airplane_ticket'],
    ['INICIAR_SESION', 'Iniciar sesión', '/iniciar-sesion', 'person'],
    ['REGISTRARSE', 'Registrarse', '/registro', 'how_to_reg'],
  ])('%s', (destino, texto, ruta, icono) => {
    expect(DESTINOS_ENLACE[destino]).toMatchObject({ texto, ruta, icono });
  });

  it('solo Promociones lleva consulta: /noticias?tipo=promociones', () => {
    expect(DESTINOS_ENLACE.PROMOCIONES.consulta).toEqual({ tipo: 'promociones' });
    for (const [destino, datos] of Object.entries(DESTINOS_ENLACE)) {
      if (destino !== 'PROMOCIONES') {
        expect(datos.consulta).toBeUndefined();
      }
    }
  });

  it('son los 8 destinos', () => {
    expect(Object.keys(DESTINOS_ENLACE)).toHaveLength(8);
  });
});
