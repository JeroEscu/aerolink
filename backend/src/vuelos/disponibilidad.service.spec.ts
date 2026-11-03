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
