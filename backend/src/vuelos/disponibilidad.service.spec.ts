import { DataSource } from 'typeorm';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { DisponibilidadService } from './disponibilidad.service';

const servicio = new DisponibilidadService(null as unknown as DataSource);

describe('DisponibilidadService.hayVentas', () => {
  it('es falso con todos los cupos completos', () => {
    expect(
      servicio.hayVentas({ PRIMERA: 25, ECONOMICA: 125 }, TipoVuelo.NACIONAL),
    ).toBe(false);
    expect(
      servicio.hayVentas(
        { PRIMERA: 50, ECONOMICA: 200 },
        TipoVuelo.INTERNACIONAL,
      ),
    ).toBe(false);
  });

  it('es verdadero si cualquier clase tiene un cupo menos', () => {
    expect(
      servicio.hayVentas({ PRIMERA: 24, ECONOMICA: 125 }, TipoVuelo.NACIONAL),
    ).toBe(true);
    expect(
      servicio.hayVentas(
        { PRIMERA: 50, ECONOMICA: 199 },
        TipoVuelo.INTERNACIONAL,
      ),
    ).toBe(true);
  });

  it('usa la capacidad del tipo: 125 en económica es completo en nacional, no en internacional', () => {
    const cupos = { PRIMERA: 50, ECONOMICA: 125 };
    expect(servicio.hayVentas(cupos, TipoVuelo.INTERNACIONAL)).toBe(true);
  });
});

describe('DisponibilidadService.resumenVentas (HU11-V2, E7)', () => {
  const crearConFilas = (
    vuelo: { tipo: TipoVuelo; salida: Date } | null,
    pagados = '7',
    sinPagar = '1',
    pagadas = '2',
  ) => {
    const query = jest.fn((sql: string) => {
      if (sql.includes('FROM vuelo WHERE')) {
        return Promise.resolve(vuelo ? [vuelo] : []);
      }
      return Promise.resolve([{ pagados, sin_pagar: sinPagar, pagadas }]);
    });
    const servicio = new DisponibilidadService({
      manager: { query },
    } as unknown as DataSource);
    return { servicio, query };
  };
  const SALIDA = new Date('2026-12-10T15:00:00Z');

  it('cuenta tiquetes pagados, reservas sin pagar y reservas pagadas sin resolución', async () => {
    const { servicio, query } = crearConFilas({
      tipo: TipoVuelo.NACIONAL,
      salida: SALIDA,
    });
    expect(
      await servicio.resumenVentas(
        1020,
        undefined,
        new Date('2026-12-01T00:00:00Z'),
      ),
    ).toEqual({
      tiquetesPagados: 7,
      reservasSinPagar: 1,
      reservasPagadas: 2,
      sinVentana: false,
    });
    const conteo = query.mock.calls
      .map((c) => (c as unknown as string[])[0])
      .find((s) => s.includes('AS pagadas'))!;
    expect(conteo).toContain('NOT EXISTS');
    expect(conteo).toContain("r.estado = 'PAGADA'");
  });

  it.each([
    [
      'nacional, 1 ms antes del plazo',
      TipoVuelo.NACIONAL,
      14 * 3600e3 - 1,
      false,
    ],
    ['nacional, en el plazo exacto', TipoVuelo.NACIONAL, 14 * 3600e3, true],
    [
      'internacional, 1 ms antes del plazo',
      TipoVuelo.INTERNACIONAL,
      12 * 3600e3 - 1,
      false,
    ],
    [
      'internacional, en el plazo exacto',
      TipoVuelo.INTERNACIONAL,
      12 * 3600e3,
      true,
    ],
  ])('sinVentana: %s', async (_n, tipo, desdeMedianoche, esperado) => {
    const { servicio } = crearConFilas({ tipo, salida: SALIDA });
    const ahora = new Date(
      new Date('2026-12-10T00:00:00Z').getTime() + desdeMedianoche,
    );
    expect(
      (await servicio.resumenVentas(1020, undefined, ahora)).sinVentana,
    ).toBe(esperado);
  });

  it('un vuelo inexistente es 404', async () => {
    const { servicio } = crearConFilas(null);
    await expect(servicio.resumenVentas(9999)).rejects.toMatchObject({
      estadoHttp: 404,
    });
  });
});
