import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BusquedaProvisional } from './busqueda-provisional';

describe('BusquedaProvisional', () => {
  it('muestra el aviso de que la búsqueda llega después y un enlace al inicio', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(BusquedaProvisional);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('h1').length).toBe(1);
    expect(el.textContent).toContain('La búsqueda de vuelos llega en la siguiente iteración.');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/');
  });
});
