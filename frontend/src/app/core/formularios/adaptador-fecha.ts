import { Injectable } from '@angular/core';
import { MatDateFormats, NativeDateAdapter } from '@angular/material/core';

/** Formato de la fecha escrita en el campo. */
export const FORMATO_FECHA_CAMPO = 'dd/mm/aaaa';

const FECHA_ESCRITA = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;

/**
 * Adaptador de fechas de Aerolink: la fecha se escribe y se muestra como `dd/mm/aaaa`. El
 * `NativeDateAdapter` entiende `mm/dd/aaaa`, por eso se sobrescriben `parse` y `format`.
 */
@Injectable()
export class AdaptadorFecha extends NativeDateAdapter {
  override parse(valor: unknown): Date | null {
    if (typeof valor === 'number') {
      return new Date(valor);
    }
    if (typeof valor !== 'string' || valor.trim() === '') {
      return null;
    }
    const coincidencia = FECHA_ESCRITA.exec(valor.trim());
    if (coincidencia === null) {
      return this.invalid();
    }
    const dia = Number(coincidencia[1]);
    const mes = Number(coincidencia[2]);
    const anio = Number(coincidencia[3]);
    const fecha = new Date(anio, mes - 1, dia);
    // Un 31/02 se desbordaría al mes siguiente: no es una fecha real.
    const real =
      fecha.getFullYear() === anio && fecha.getMonth() === mes - 1 && fecha.getDate() === dia;
    return real ? fecha : this.invalid();
  }

  override format(fecha: Date, formato: object): string {
    if ((formato as unknown) === FORMATO_FECHA_CAMPO) {
      if (!this.isValid(fecha)) {
        throw Error('AdaptadorFecha: no se puede dar formato a una fecha inválida.');
      }
      const dos = (n: number) => String(n).padStart(2, '0');
      return `${dos(fecha.getDate())}/${dos(fecha.getMonth() + 1)}/${fecha.getFullYear()}`;
    }
    return super.format(fecha, formato);
  }
}

export const FORMATOS_FECHA: MatDateFormats = {
  parse: { dateInput: FORMATO_FECHA_CAMPO },
  display: {
    dateInput: FORMATO_FECHA_CAMPO,
    monthYearLabel: { year: 'numeric', month: 'long' },
    dateA11yLabel: { year: 'numeric', month: 'long', day: 'numeric' },
    monthYearA11yLabel: { year: 'numeric', month: 'long' },
  },
};
