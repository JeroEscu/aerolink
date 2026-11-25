import { Ciudad } from '../modelos/vuelo';
import {
  ciudadesDeDestino,
  ciudadesDeOrigen,
  destinoSigueValido,
  destinoValidoDeBusqueda,
  destinosDeBusqueda,
} from './ciudades-por-tipo';

const colombianas = Array.from({ length: 32 }, (_, i) => `Colombia ${i + 1}`);
const ciudades: Ciudad[] = [
  ...colombianas.map((nombre, i) => ({
    id: `co-${i}`,
    nombre,
    codigoPais: 'CO',
    zonaHoraria: 'America/Bogota',
    habilitadaInternacional: i < 5,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
  })),
  ...['Madrid', 'Londres', 'Miami', 'Ciudad de México', 'Lima'].map((nombre, i) => ({
    id: `ex-${i}`,
    nombre,
    codigoPais: 'XX',
    zonaHoraria: 'UTC',
    habilitadaInternacional: true,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
  })),
];

describe('ciudades por tipo', () => {
  it('nacional: las 32 colombianas', () => {
    expect(ciudadesDeOrigen(ciudades, 'NACIONAL')).toHaveLength(32);
  });

  it('internacional: solo las 10 habilitadas', () => {
    expect(ciudadesDeOrigen(ciudades, 'INTERNACIONAL')).toHaveLength(10);
  });

  it('nacional: el destino excluye el origen', () => {
    const destinos = ciudadesDeDestino(ciudades, 'NACIONAL', 'co-3');
    expect(destinos).toHaveLength(31);
    expect(destinos.some((c) => c.id === 'co-3')).toBe(false);
    expect(ciudadesDeDestino(ciudades, 'NACIONAL', null)).toHaveLength(32);
  });

  it('internacional con origen colombiano: las 5 del exterior', () => {
    const destinos = ciudadesDeDestino(ciudades, 'INTERNACIONAL', 'co-0');
    expect(destinos).toHaveLength(5);
    expect(destinos.every((c) => c.codigoPais !== 'CO')).toBe(true);
  });

  it('internacional con origen del exterior: las 5 colombianas habilitadas', () => {
    const destinos = ciudadesDeDestino(ciudades, 'INTERNACIONAL', 'ex-1');
    expect(destinos).toHaveLength(5);
    expect(destinos.every((c) => c.codigoPais === 'CO' && c.habilitadaInternacional)).toBe(true);
  });

  it('internacional sin origen: las 10 habilitadas', () => {
    expect(ciudadesDeDestino(ciudades, 'INTERNACIONAL', null)).toHaveLength(10);
  });

  it('destinoSigueValido: cambia de lado el origen y el destino deja de valer', () => {
    expect(destinoSigueValido(ciudades, 'INTERNACIONAL', 'co-0', 'ex-0')).toBe(true);
    expect(destinoSigueValido(ciudades, 'INTERNACIONAL', 'ex-1', 'ex-0')).toBe(false);
    expect(destinoSigueValido(ciudades, 'NACIONAL', 'co-0', 'co-0')).toBe(false);
    expect(destinoSigueValido(ciudades, 'NACIONAL', 'co-0', 'co-9')).toBe(true);
  });

  describe('destinosDeBusqueda (B5.2)', () => {
    // co-0..co-4 habilitadas (como Pereira); co-20 no lo está (como Leticia); ex-* es el exterior.
    it('origen colombiano habilitado: las otras 31 colombianas y las 5 del exterior', () => {
      const destinos = destinosDeBusqueda(ciudades, 'co-0');
      expect(destinos).toHaveLength(36);
      expect(destinos.some((c) => c.id === 'co-0')).toBe(false);
      expect(destinos.filter((c) => c.codigoPais !== 'CO')).toHaveLength(5);
    });

    it('origen colombiano no habilitado: solo las otras 31 colombianas', () => {
      const destinos = destinosDeBusqueda(ciudades, 'co-20');
      expect(destinos).toHaveLength(31);
      expect(destinos.every((c) => c.codigoPais === 'CO' && c.id !== 'co-20')).toBe(true);
    });

    it('origen del exterior: solo las 5 colombianas habilitadas', () => {
      const destinos = destinosDeBusqueda(ciudades, 'ex-0');
      expect(destinos).toHaveLength(5);
      expect(destinos.every((c) => c.codigoPais === 'CO' && c.habilitadaInternacional)).toBe(true);
    });

    it('sin origen: todas las ciudades', () => {
      expect(destinosDeBusqueda(ciudades, null)).toHaveLength(37);
    });

    it('destinoValidoDeBusqueda: el destino deja de valer al cambiar de origen (B5.3)', () => {
      expect(destinoValidoDeBusqueda(ciudades, 'co-0', 'ex-0')).toBe(true);
      expect(destinoValidoDeBusqueda(ciudades, 'co-20', 'ex-0')).toBe(false);
      expect(destinoValidoDeBusqueda(ciudades, 'ex-1', 'ex-0')).toBe(false);
      expect(destinoValidoDeBusqueda(ciudades, 'co-0', 'co-0')).toBe(false);
      expect(destinoValidoDeBusqueda(ciudades, null, 'co-9')).toBe(true);
    });
  });
});
