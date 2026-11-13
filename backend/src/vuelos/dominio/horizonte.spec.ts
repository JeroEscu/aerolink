import { HORIZONTE_MAXIMO_DIAS } from '../constantes-vuelos';
import {
  fechaEnHorizonte,
  MENSAJE_FECHA_FUERA_DE_HORIZONTE,
} from './horizonte';

// 2026-06-01 12:00 en Colombia (UTC-5).
const AHORA = new Date('2026-06-01T17:00:00Z');

describe('fechaEnHorizonte', () => {
  it('D - 1 fuera; D y D + 365 dentro; D + 366 fuera', () => {
    expect(fechaEnHorizonte('2026-05-31', AHORA)).toBe(false);
    expect(fechaEnHorizonte('2026-06-01', AHORA)).toBe(true);
    expect(fechaEnHorizonte('2027-06-01', AHORA)).toBe(true);
    expect(fechaEnHorizonte('2027-06-02', AHORA)).toBe(false);
  });

  it('23:30 en Colombia (UTC ya es D + 1) sigue siendo D', () => {
    const tarde = new Date('2026-06-02T04:30:00Z'); // 23:30 del 1 de junio
    expect(fechaEnHorizonte('2026-06-01', tarde)).toBe(true);
    expect(fechaEnHorizonte('2027-06-01', tarde)).toBe(true);
    expect(fechaEnHorizonte('2027-06-02', tarde)).toBe(false);
  });

  it('00:30 en Colombia ya es el día siguiente', () => {
    const madrugada = new Date('2026-06-02T05:30:00Z'); // 00:30 del 2 de junio
    expect(fechaEnHorizonte('2026-06-01', madrugada)).toBe(false);
    expect(fechaEnHorizonte('2026-06-02', madrugada)).toBe(true);
    expect(fechaEnHorizonte('2027-06-02', madrugada)).toBe(true);
    expect(fechaEnHorizonte('2027-06-03', madrugada)).toBe(false);
  });

  it('el mensaje sale de la constante', () => {
    expect(MENSAJE_FECHA_FUERA_DE_HORIZONTE).toContain(
      String(HORIZONTE_MAXIMO_DIAS),
    );
  });
});
