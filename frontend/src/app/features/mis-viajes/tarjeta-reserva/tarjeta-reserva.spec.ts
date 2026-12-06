import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ReservaLista } from '../../../core/modelos/reserva';
import { reservaLista } from '../../../core/reservas/reservas-prueba';
import { TarjetaReserva } from './tarjeta-reserva';

describe('TarjetaReserva (HU19-V1)', () => {
  const texto = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();

  function crear(reserva: ReservaLista) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(TarjetaReserva);
    fixture.componentRef.setInput('reserva', reserva);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('muestra código, vuelo y ruta, plazo en hora de Colombia y total, sin fecha, clase ni pasajeros', () => {
    const el = crear(reservaLista());
    expect(texto(el.querySelector('.codigo-reserva')!)).toBe('R000123');
    expect(texto(el.querySelector('h2')!)).toBe('Vuelo 1055 · Medellín → Bogotá');
    expect(el.querySelector('.tarjeta__detalle')).toBeNull();
    expect(texto(el)).not.toContain('pasajeros');
    expect(texto(el.querySelector('.tarjeta__plazo')!)).toContain(
      'Paga antes del 17/11/2026 a las 09:41',
    );
    expect(texto(el.querySelector('.tarjeta__total')!)).toContain('Total de la reserva$306.000');
  });

  it('«Vence hoy» es solo texto con icono: sin clase de resalte ni contador', () => {
    const el = crear(reservaLista({ venceHoy: true }));
    const hoy = el.querySelector('.tarjeta__hoy')!;
    expect(texto(hoy)).toContain('Vence hoy');
    expect(hoy.querySelector('mat-icon')).not.toBeNull();
    const tarjeta = el.querySelector('article')!;
    expect(tarjeta.className).toBe('tarjeta');
    expect(el.querySelector('[class*="aviso"], [class*="resalt"], [class*="alerta"]')).toBeNull();
    expect(texto(el)).not.toMatch(/quedan\s+\d/);
    // El plazo sigue visible con la fecha y la hora
    expect(texto(el.querySelector('.tarjeta__plazo')!)).toContain('Paga antes del');
  });

  it('una reserva que vence mañana no muestra «Vence hoy»', () => {
    const el = crear(reservaLista({ venceHoy: false }));
    expect(el.querySelector('.tarjeta__hoy')).toBeNull();
    expect(texto(el)).not.toContain('Vence hoy');
  });

  it('el enlace al detalle tiene nombre accesible con el código y apunta a /mis-viajes/:id', () => {
    const el = crear(reservaLista({ id: 'abc-1', codigo: 'R000200' }));
    const enlace = el.querySelector<HTMLAnchorElement>('a.tarjeta__enlace')!;
    expect(enlace.getAttribute('aria-label')).toBe('Ver detalle de la reserva R000200');
    expect(enlace.getAttribute('href')).toBe('/mis-viajes/abc-1');
  });

  it('no ofrece «Pagar»', () => {
    const el = crear(reservaLista());
    expect(texto(el)).not.toContain('Pagar');
  });
});
