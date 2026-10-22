import { TestBed } from '@angular/core/testing';
import { DateAdapter, MAT_DATE_FORMATS, MAT_DATE_LOCALE } from '@angular/material/core';
import { AdaptadorFecha, FORMATO_FECHA_CAMPO, FORMATOS_FECHA } from './adaptador-fecha';

describe('AdaptadorFecha', () => {
  let adaptador: DateAdapter<Date>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DATE_LOCALE, useValue: 'es-CO' },
        { provide: DateAdapter, useClass: AdaptadorFecha },
        { provide: MAT_DATE_FORMATS, useValue: FORMATOS_FECHA },
      ],
    });
    adaptador = TestBed.inject(DateAdapter);
  });

  describe('parse (dd/mm/aaaa)', () => {
    it('interpreta día, mes y año en ese orden', () => {
      const fecha = adaptador.parse('14/03/1998', FORMATO_FECHA_CAMPO);
      expect(fecha).toEqual(new Date(1998, 2, 14));
    });

    it('no confunde dd/mm con mm/dd', () => {
      expect(adaptador.parse('03/04/2000', FORMATO_FECHA_CAMPO)).toEqual(new Date(2000, 3, 3));
    });

    it('acepta día y mes de una cifra y otros separadores', () => {
      expect(adaptador.parse('4/3/1998', FORMATO_FECHA_CAMPO)).toEqual(new Date(1998, 2, 4));
      expect(adaptador.parse('04-03-1998', FORMATO_FECHA_CAMPO)).toEqual(new Date(1998, 2, 4));
    });

    it.each(['31/02/2000', '32/01/2000', '10/13/2000', '14/03', 'hola', '1998-03-14'])(
      'rechaza «%s»',
      (texto) => {
        const fecha = adaptador.parse(texto, FORMATO_FECHA_CAMPO);
        expect(fecha).not.toBeNull();
        expect(adaptador.isValid(fecha as Date)).toBe(false);
      },
    );

    it('vacío es null', () => {
      expect(adaptador.parse('', FORMATO_FECHA_CAMPO)).toBeNull();
      expect(adaptador.parse('   ', FORMATO_FECHA_CAMPO)).toBeNull();
    });
  });

  describe('format', () => {
    it('muestra dd/mm/aaaa con ceros', () => {
      expect(adaptador.format(new Date(1998, 2, 4), FORMATO_FECHA_CAMPO)).toBe('04/03/1998');
      expect(adaptador.format(new Date(2026, 9, 18), FORMATO_FECHA_CAMPO)).toBe('18/10/2026');
    });

    it('lo que se muestra se vuelve a leer igual', () => {
      const fecha = new Date(1987, 11, 31);
      const texto = adaptador.format(fecha, FORMATO_FECHA_CAMPO);
      expect(adaptador.parse(texto, FORMATO_FECHA_CAMPO)).toEqual(fecha);
    });

    it('los demás formatos (calendario) siguen siendo los nativos', () => {
      const etiqueta = adaptador.format(
        new Date(1998, 2, 14),
        FORMATOS_FECHA.display.monthYearLabel,
      );
      expect(etiqueta.toLowerCase()).toContain('marzo');
    });
  });
});
