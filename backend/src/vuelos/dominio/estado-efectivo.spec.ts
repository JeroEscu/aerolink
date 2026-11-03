import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import {
  efectivamenteProgramado,
  esVisible,
  estadoEfectivo,
  visibleSegunU2,
} from './estado-efectivo';

const AHORA = new Date('2026-12-01T12:00:00Z');
const PASADA = new Date('2026-12-01T11:00:00Z');
const FUTURA = new Date('2026-12-01T13:00:00Z');

describe('estadoEfectivo', () => {
  it('un PROGRAMADO con salida pasada es REALIZADO (B4.1)', () => {
    expect(
      estadoEfectivo({ estado: EstadoVuelo.PROGRAMADO, salida: PASADA }, AHORA),
    ).toBe(EstadoVuelo.REALIZADO);
  });

  it('un PROGRAMADO con salida futura sigue PROGRAMADO (B4.1)', () => {
    expect(
      estadoEfectivo({ estado: EstadoVuelo.PROGRAMADO, salida: FUTURA }, AHORA),
    ).toBe(EstadoVuelo.PROGRAMADO);
  });

  it('la salida exactamente ahora ya es REALIZADO (coincide con salida > now())', () => {
    expect(
      estadoEfectivo({ estado: EstadoVuelo.PROGRAMADO, salida: AHORA }, AHORA),
    ).toBe(EstadoVuelo.REALIZADO);
  });

  it.each([EstadoVuelo.REALIZADO, EstadoVuelo.CANCELADO])(
    'un %s conserva su estado con salida pasada o futura (B4.2)',
    (estado) => {
      expect(estadoEfectivo({ estado, salida: PASADA }, AHORA)).toBe(estado);
      expect(estadoEfectivo({ estado, salida: FUTURA }, AHORA)).toBe(estado);
    },
  );

  it('sin segundo argumento usa la hora actual', () => {
    expect(
      estadoEfectivo({
        estado: EstadoVuelo.PROGRAMADO,
        salida: new Date(Date.now() - 1000),
      }),
    ).toBe(EstadoVuelo.REALIZADO);
  });
});

describe('efectivamenteProgramado', () => {
  it('arma el fragmento con el alias', () => {
    expect(efectivamenteProgramado('v')).toBe(
      "(v.estado = 'PROGRAMADO' AND v.salida > now())",
    );
  });

  it.each(['', 'V', '1v', 'v; --', 'v.x', 'v x'])(
    'rechaza el alias no válido «%s»',
    (alias) => {
      expect(() => efectivamenteProgramado(alias)).toThrow();
    },
  );
});

describe('esVisible y visibleSegunU2 (U2)', () => {
  const H = 3_600_000;
  const ahora = new Date('2026-12-01T12:00:00Z');
  const en = (ms: number) => new Date(ahora.getTime() + ms);

  it('nacional: visible con más de 1 h; a 1 h exacta o menos, oculto (U2)', () => {
    const v = { estado: EstadoVuelo.PROGRAMADO, tipo: TipoVuelo.NACIONAL };
    expect(esVisible({ ...v, salida: en(H + 1) }, ahora)).toBe(true);
    expect(esVisible({ ...v, salida: en(H) }, ahora)).toBe(false);
    expect(esVisible({ ...v, salida: en(H - 1) }, ahora)).toBe(false);
  });

  it('internacional: visible con más de 3 h; a 3 h exacta o menos, oculto (U2)', () => {
    const v = { estado: EstadoVuelo.PROGRAMADO, tipo: TipoVuelo.INTERNACIONAL };
    expect(esVisible({ ...v, salida: en(3 * H + 1) }, ahora)).toBe(true);
    expect(esVisible({ ...v, salida: en(3 * H) }, ahora)).toBe(false);
    expect(esVisible({ ...v, salida: en(3 * H - 1) }, ahora)).toBe(false);
  });

  it.each([EstadoVuelo.CANCELADO, EstadoVuelo.REALIZADO])(
    'un %s nunca es visible',
    (estado) => {
      expect(
        esVisible(
          { estado, tipo: TipoVuelo.NACIONAL, salida: en(48 * H) },
          ahora,
        ),
      ).toBe(false);
    },
  );

  it('el SQL sale de las constantes y rechaza alias no válidos', () => {
    expect(visibleSegunU2('v')).toBe(
      "(v.salida > now() + (CASE v.tipo WHEN 'NACIONAL' THEN 1 ELSE 3 END) * interval '1 hour')",
    );
    expect(() => visibleSegunU2('v; DROP')).toThrow();
  });
});
