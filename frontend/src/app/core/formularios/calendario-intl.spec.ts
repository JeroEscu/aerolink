import { TestBed } from '@angular/core/testing';
import { MatDatepickerIntl } from '@angular/material/datepicker';
import { CalendarioIntl } from './calendario-intl';

describe('CalendarioIntl (B8.3)', () => {
  let intl: MatDatepickerIntl;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MatDatepickerIntl, useClass: CalendarioIntl }],
    });
    intl = TestBed.inject(MatDatepickerIntl);
  });

  it('provee la clase en español en lugar de la de Material', () => {
    expect(intl).toBeInstanceOf(CalendarioIntl);
  });

  it('todos los textos del calendario están en español', () => {
    expect(intl.calendarLabel).toBe('Calendario');
    expect(intl.openCalendarLabel).toBe('Abrir calendario');
    expect(intl.closeCalendarLabel).toBe('Cerrar calendario');
    expect(intl.prevMonthLabel).toBe('Mes anterior');
    expect(intl.nextMonthLabel).toBe('Mes siguiente');
    expect(intl.prevYearLabel).toBe('Año anterior');
    expect(intl.nextYearLabel).toBe('Año siguiente');
    expect(intl.prevMultiYearLabel).toBe('24 años anteriores');
    expect(intl.nextMultiYearLabel).toBe('24 años siguientes');
    expect(intl.switchToMonthViewLabel).toBe('Elegir el día');
    expect(intl.switchToMultiYearViewLabel).toBe('Elegir el mes y el año');
  });

  it('el rango de años se escribe en español', () => {
    expect(intl.formatYearRange('2026', '2049')).toBe('2026 – 2049');
    expect(intl.formatYearRangeLabel('2026', '2049')).toBe('2026 a 2049');
  });
});
