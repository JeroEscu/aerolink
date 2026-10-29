import { EstadoVuelo } from '../../common/enums/estado-vuelo.enum';
import { efectivamenteProgramado, estadoEfectivo } from './estado-efectivo';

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
