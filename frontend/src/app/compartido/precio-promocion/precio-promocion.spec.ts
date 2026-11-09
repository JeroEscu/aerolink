import { TestBed } from '@angular/core/testing';
import { PrecioPromocion } from './precio-promocion';

describe('PrecioPromocion', () => {
  function mostrar(costo: number, precio: number, porcentaje: number | null): HTMLElement {
    const fixture = TestBed.createComponent(PrecioPromocion);
    fixture.componentRef.setInput('costo', costo);
    fixture.componentRef.setInput('precio', precio);
    fixture.componentRef.setInput('porcentaje', porcentaje);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('con promoción muestra el original tachado, la insignia y el final', () => {
    const el = mostrar(210000, 157500, 25);
    expect(el.querySelector('s')?.textContent).toContain('$ 210.000');
    expect(el.querySelector('.promo')?.textContent).toContain('-25 %');
    expect(el.querySelector('.promo mat-icon')?.textContent?.trim()).toBe('sell');
    expect(el.querySelector('strong')?.textContent).toContain('$ 157.500');
  });

  it('con promoción, los lectores oyen «Precio original, Precio con promoción» y no la parte visual', () => {
    const el = mostrar(210000, 157500, 25);
    expect(el.querySelector('.solo-lectores')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Precio original $ 210.000. Precio con promoción $ 157.500, descuento 25 %.',
    );
    expect(el.querySelector('.visual')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('sin promoción solo muestra el precio', () => {
    const el = mostrar(210000, 210000, null);
    expect(el.querySelector('s')).toBeNull();
    expect(el.querySelector('.promo')).toBeNull();
    expect(el.textContent).toContain('$ 210.000');
  });
});
