import {
  aInstante,
  etiquetaZonaEn,
  fechaHoraColombia,
  hoyEnZona,
  horaVuelo,
} from './hora-vuelo';

describe('hora-vuelo', () => {
  it('fechaHoraColombia da la hora de Colombia', () => {
    expect(fechaHoraColombia(new Date('2026-11-21T04:45:00Z'))).toBe(
      '20/11/2026 23:45',
    );
  });

  describe('aInstante', () => {
    it('Bogotá no cambia de hora: 23:45 local es 04:45 UTC del día siguiente', () => {
      expect(
        aInstante('2026-11-20', '23:45', 'America/Bogota')?.toISOString(),
      ).toBe('2026-11-21T04:45:00.000Z');
    });

    it('Madrid usa UTC+1 en invierno y UTC+2 en verano', () => {
      expect(
        aInstante('2026-01-15', '10:30', 'Europe/Madrid')?.toISOString(),
      ).toBe('2026-01-15T09:30:00.000Z');
      expect(
        aInstante('2026-07-15', '10:30', 'Europe/Madrid')?.toISOString(),
      ).toBe('2026-07-15T08:30:00.000Z');
    });

    it('rechaza una hora inexistente por el cambio de horario (Nueva York, 2026-03-08 02:30)', () => {
      expect(aInstante('2026-03-08', '02:30', 'America/New_York')).toBeNull();
    });

    it('una hora repetida toma la primera (Nueva York, 2026-11-01 01:30 -> UTC-4)', () => {
      expect(
        aInstante('2026-11-01', '01:30', 'America/New_York')?.toISOString(),
      ).toBe('2026-11-01T05:30:00.000Z');
    });

    it.each([
      ['2026-02-30', '10:00'],
      ['2026-13-01', '10:00'],
      ['texto', '10:00'],
      ['2026-05-10', '24:00'],
      ['2026-05-10', '9:5'],
    ])('rechaza %s %s', (fecha, hora) => {
      expect(aInstante(fecha, hora, 'America/Bogota')).toBeNull();
    });
  });

  describe('horaVuelo y etiquetaZona', () => {
    it('formatea en la zona de la ciudad', () => {
      expect(
        horaVuelo(
          new Date('2026-11-21T04:45:00.000Z'),
          'America/Bogota',
          'Medellín',
        ),
      ).toEqual({
        instante: '2026-11-21T04:45:00.000Z',
        fecha: '20/11/2026',
        hora: '23:45',
        ciudad: 'Medellín',
        zona: 'UTC-5',
      });
    });

    it('Londres en invierno es UTC+0', () => {
      expect(
        horaVuelo(new Date('2026-01-10T12:00:00Z'), 'Europe/London', 'Londres')
          .zona,
      ).toBe('UTC+0');
    });

    it('Madrid cambia de etiqueta con el horario', () => {
      expect(
        etiquetaZonaEn(new Date('2026-01-10T12:00:00Z'), 'Europe/Madrid'),
      ).toBe('UTC+1');
      expect(
        etiquetaZonaEn(new Date('2026-07-10T12:00:00Z'), 'Europe/Madrid'),
      ).toBe('UTC+2');
    });

    it('una zona de media hora lleva los minutos', () => {
      expect(
        etiquetaZonaEn(new Date('2026-01-10T12:00:00Z'), 'Asia/Kolkata'),
      ).toBe('UTC+5:30');
    });
  });

  it('hoyEnZona da el día calendario de la zona', () => {
    expect(hoyEnZona('America/Bogota', new Date('2026-05-10T03:00:00Z'))).toBe(
      '2026-05-09',
    );
  });
});
