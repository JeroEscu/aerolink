import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { horaVuelo } from '../../vuelos/dominio/hora-vuelo';
import { horaEmbarque } from './embarque';

describe('horaEmbarque (CK8)', () => {
  const salida = new Date('2026-12-01T15:30:00Z'); // 10:30 en Bogotá

  it('nacional: 40 minutos antes de la salida', () => {
    expect(horaEmbarque(salida, TipoVuelo.NACIONAL).toISOString()).toBe(
      '2026-12-01T14:50:00.000Z',
    );
  });

  it('internacional: 60 minutos antes de la salida', () => {
    expect(horaEmbarque(salida, TipoVuelo.INTERNACIONAL).toISOString()).toBe(
      '2026-12-01T14:30:00.000Z',
    );
  });

  it('se formatea en la hora del origen', () => {
    const nacional = horaVuelo(
      horaEmbarque(salida, TipoVuelo.NACIONAL),
      'America/Bogota',
      'Pereira',
    );
    expect(nacional.hora).toBe('09:50');
    expect(nacional.fecha).toBe('01/12/2026');
    const internacional = horaVuelo(
      horaEmbarque(salida, TipoVuelo.INTERNACIONAL),
      'Europe/Madrid',
      'Madrid',
    );
    expect(internacional.hora).toBe('15:30');
    expect(internacional.zona).toBe('UTC+1');
  });

  it('cruza la medianoche en la zona del origen', () => {
    const tarde = new Date('2026-12-02T05:20:00Z'); // 00:20 en Bogotá
    const e = horaVuelo(
      horaEmbarque(tarde, TipoVuelo.NACIONAL),
      'America/Bogota',
      'Pereira',
    );
    expect(e.fecha).toBe('01/12/2026');
    expect(e.hora).toBe('23:40');
  });
});
