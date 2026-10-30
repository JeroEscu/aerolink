import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import {
  MENSAJE_CIUDAD_NO_HABILITADA,
  MENSAJE_DOS_EXTRANJERAS,
  MENSAJE_MISMA_CIUDAD,
  motivoRutaInvalida,
  PuntoRuta,
  calcularDuracionMinutos,
  calcularLlegada,
  deducirTipoVuelo,
  distanciaKm,
} from './ruta';

// Coordenadas de docs/fuente/ciudades.csv.
const ciudad = (
  codigoPais: string,
  latitud: number,
  longitud: number,
  habilitadaInternacional: boolean,
): PuntoRuta => ({ codigoPais, latitud, longitud, habilitadaInternacional });

const PEREIRA = ciudad('CO', 4.8133, -75.6961, true);
const BOGOTA = ciudad('CO', 4.711, -74.0721, true);
const MEDELLIN = ciudad('CO', 6.2442, -75.5812, true);
const LETICIA = ciudad('CO', -4.2153, -69.9406, false);
const ARMENIA = ciudad('CO', 4.5339, -75.6811, false);
const MADRID = ciudad('ES', 40.4168, -3.7038, true);
const LONDRES = ciudad('GB', 51.5074, -0.1278, true);
const MIAMI = ciudad('US', 25.7617, -80.1918, true);

describe('ruta', () => {
  describe('distanciaKm y calcularDuracionMinutos (B8.1)', () => {
    it('Pereira a Bogotá dura 45 minutos', () => {
      expect(distanciaKm(PEREIRA, BOGOTA)).toBeCloseTo(180, -1);
      expect(calcularDuracionMinutos(PEREIRA, BOGOTA)).toBe(45);
    });

    it('Bogotá a Madrid dura 635 minutos y por encima de 8000 km', () => {
      expect(distanciaKm(BOGOTA, MADRID)).toBeGreaterThan(8000);
      expect(calcularDuracionMinutos(BOGOTA, MADRID)).toBe(635);
    });

    it('la distancia es simétrica y la de una ciudad a sí misma es cero', () => {
      expect(distanciaKm(BOGOTA, MADRID)).toBeCloseTo(
        distanciaKm(MADRID, BOGOTA),
        6,
      );
      expect(distanciaKm(BOGOTA, BOGOTA)).toBe(0);
    });

    it('redondea hacia arriba a múltiplos de 5, con el borde exacto', () => {
      const origen = ciudad('CO', 0, 0, true);
      // Sobre el ecuador un grado de longitud mide 2 * pi * 6371 / 360 km.
      const aKm = (km: number) => ciudad('CO', 0, km / 111.19492664, true);
      // 0 km: 30 min, ya múltiplo de 5.
      expect(calcularDuracionMinutos(origen, origen)).toBe(30);
      // 100 km = 7,5 min + 30 = 37,5 -> 40.
      expect(calcularDuracionMinutos(origen, aKm(100))).toBe(40);
      // 195 km = 14,625 + 30 = 44,6 -> 45.
      expect(calcularDuracionMinutos(origen, aKm(195))).toBe(45);
      // 205 km = 15,375 + 30 = 45,4 -> 50 (un poco más del múltiplo exacto).
      expect(calcularDuracionMinutos(origen, aKm(205))).toBe(50);
    });
  });

  describe('calcularLlegada (B8.2)', () => {
    it('suma los minutos a la salida en UTC', () => {
      const salida = new Date('2026-12-01T23:30:00Z');
      expect(calcularLlegada(salida, 45).toISOString()).toBe(
        '2026-12-02T00:15:00.000Z',
      );
      expect(salida.toISOString()).toBe('2026-12-01T23:30:00.000Z');
    });
  });

  describe('deducirTipoVuelo (B8.3)', () => {
    it('dos capitales colombianas distintas son NACIONAL, estén o no habilitadas', () => {
      expect(deducirTipoVuelo(PEREIRA, BOGOTA)).toBe(TipoVuelo.NACIONAL);
      expect(deducirTipoVuelo(LETICIA, ARMENIA)).toBe(TipoVuelo.NACIONAL);
    });

    it('una colombiana habilitada y una extranjera habilitada son INTERNACIONAL en ambos sentidos', () => {
      expect(deducirTipoVuelo(BOGOTA, MADRID)).toBe(TipoVuelo.INTERNACIONAL);
      expect(deducirTipoVuelo(MIAMI, MEDELLIN)).toBe(TipoVuelo.INTERNACIONAL);
    });

    it('dos extranjeras no son válidas (Madrid a Londres)', () => {
      expect(deducirTipoVuelo(MADRID, LONDRES)).toBeNull();
    });

    it('una colombiana no habilitada con una extranjera no es válida (Leticia a Madrid)', () => {
      expect(deducirTipoVuelo(LETICIA, MADRID)).toBeNull();
      expect(deducirTipoVuelo(MADRID, LETICIA)).toBeNull();
    });

    it('la misma ciudad como origen y destino no es válida', () => {
      expect(deducirTipoVuelo(BOGOTA, BOGOTA)).toBeNull();
    });
  });

  describe('motivoRutaInvalida', () => {
    it('misma ciudad', () => {
      expect(motivoRutaInvalida(BOGOTA, BOGOTA)).toBe(MENSAJE_MISMA_CIUDAD);
    });

    it('dos ciudades extranjeras', () => {
      expect(motivoRutaInvalida(MADRID, LONDRES)).toBe(MENSAJE_DOS_EXTRANJERAS);
    });

    it('ciudad colombiana no habilitada', () => {
      expect(motivoRutaInvalida(MADRID, LETICIA)).toBe(
        MENSAJE_CIUDAD_NO_HABILITADA,
      );
    });

    it('rutas válidas devuelven null', () => {
      expect(motivoRutaInvalida(BOGOTA, MADRID)).toBeNull();
      expect(motivoRutaInvalida(PEREIRA, BOGOTA)).toBeNull();
    });
  });
});
