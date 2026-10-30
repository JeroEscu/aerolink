import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { huboChoque, validarAnticipacion } from './salida';

const AHORA = new Date('2026-06-01T12:00:00Z');
const despues = (ms: number) => new Date(AHORA.getTime() + ms);
const H = 3_600_000;
const D = 24 * H;

describe('salida', () => {
  describe('validarAnticipacion (B1.4)', () => {
    it('nacional: 3 h exactas se aceptan y un milisegundo menos se rechaza', () => {
      expect(
        validarAnticipacion(despues(3 * H), TipoVuelo.NACIONAL, AHORA),
      ).toBeNull();
      expect(
        validarAnticipacion(despues(3 * H - 1), TipoVuelo.NACIONAL, AHORA),
      ).toMatch(/al menos 3 horas/);
    });

    it('internacional: 6 h exactas se aceptan y menos se rechaza', () => {
      expect(
        validarAnticipacion(despues(6 * H), TipoVuelo.INTERNACIONAL, AHORA),
      ).toBeNull();
      expect(
        validarAnticipacion(despues(6 * H - 1), TipoVuelo.INTERNACIONAL, AHORA),
      ).not.toBeNull();
      expect(
        validarAnticipacion(despues(4 * H), TipoVuelo.NACIONAL, AHORA),
      ).toBeNull();
      expect(
        validarAnticipacion(despues(4 * H), TipoVuelo.INTERNACIONAL, AHORA),
      ).not.toBeNull();
    });

    it('365 días exactos se aceptan y un milisegundo más se rechaza', () => {
      expect(
        validarAnticipacion(despues(365 * D), TipoVuelo.NACIONAL, AHORA),
      ).toBeNull();
      expect(
        validarAnticipacion(despues(365 * D + 1), TipoVuelo.NACIONAL, AHORA),
      ).toMatch(/365 días/);
    });

    it('una salida pasada se rechaza', () => {
      expect(
        validarAnticipacion(despues(-H), TipoVuelo.NACIONAL, AHORA),
      ).not.toBeNull();
    });
  });

  describe('huboChoque (B1.5)', () => {
    const base = new Date('2026-06-10T10:00:00Z');
    it('29 minutos choca, en cualquier sentido', () => {
      expect(huboChoque(base, new Date(base.getTime() + 29 * 60_000))).toBe(
        true,
      );
      expect(huboChoque(base, new Date(base.getTime() - 29 * 60_000))).toBe(
        true,
      );
    });
    it('30 minutos exactos no choca', () => {
      expect(huboChoque(base, new Date(base.getTime() + 30 * 60_000))).toBe(
        false,
      );
    });
  });
});
