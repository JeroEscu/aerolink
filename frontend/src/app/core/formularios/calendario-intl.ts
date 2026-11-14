import { Injectable } from '@angular/core';
import { MatDatepickerIntl } from '@angular/material/datepicker';

/**
 * Textos del calendario de Material en español (m8 de la 013). Se provee una vez en `app.config.ts`
 * para todos los calendarios de la aplicación.
 */
@Injectable()
export class CalendarioIntl extends MatDatepickerIntl {
  override calendarLabel = 'Calendario';
  override openCalendarLabel = 'Abrir calendario';
  override closeCalendarLabel = 'Cerrar calendario';
  override prevMonthLabel = 'Mes anterior';
  override nextMonthLabel = 'Mes siguiente';
  override prevYearLabel = 'Año anterior';
  override nextYearLabel = 'Año siguiente';
  override prevMultiYearLabel = '24 años anteriores';
  override nextMultiYearLabel = '24 años siguientes';
  override switchToMonthViewLabel = 'Elegir el día';
  override switchToMultiYearViewLabel = 'Elegir el mes y el año';
  override startDateLabel = 'Fecha de inicio';
  override endDateLabel = 'Fecha final';
  override comparisonDateLabel = 'Fecha de comparación';

  override formatYearRange(inicio: string, fin: string): string {
    return `${inicio} – ${fin}`;
  }

  override formatYearRangeLabel(inicio: string, fin: string): string {
    return `${inicio} a ${fin}`;
  }
}
