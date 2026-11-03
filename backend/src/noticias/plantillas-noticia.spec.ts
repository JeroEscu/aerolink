import { HoraVuelo } from '../vuelos/dominio/hora-vuelo';
import {
  contenidoNoticiaVuelo,
  formatearPesos,
  textoSalida,
  tituloNoticiaVuelo,
} from './plantillas-noticia';

const SALIDA: HoraVuelo = {
  instante: '2026-11-18T11:40:00.000Z',
  fecha: '18/11/2026',
  hora: '06:40',
  ciudad: 'Medellín',
  zona: 'UTC-5',
};

describe('plantillas de noticia (B2.1)', () => {
  it('el título es la ruta', () => {
    expect(tituloNoticiaVuelo('Medellín', 'Bogotá')).toBe('Medellín → Bogotá');
  });

  it('el contenido lleva la salida con zona y el costo económico', () => {
    expect(contenidoNoticiaVuelo(SALIDA, '205000.00')).toBe(
      'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5\nDesde $ 205.000',
    );
  });

  it('formatea pesos con separador de miles', () => {
    expect(formatearPesos(99999999)).toBe('$ 99.999.999');
    expect(formatearPesos('1000')).toBe('$ 1.000');
    expect(formatearPesos(5)).toBe('$ 5');
  });

  it('textoSalida', () => {
    expect(textoSalida(SALIDA)).toBe(
      'Sale el 18/11/2026 a las 06:40 · Medellín, UTC-5',
    );
  });
});
