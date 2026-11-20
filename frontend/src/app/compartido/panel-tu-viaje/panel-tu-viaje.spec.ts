import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LineaPanel, PanelTuViaje } from './panel-tu-viaje';

const ida: LineaPanel = {
  titulo: 'Vuelo de ida · 1056',
  detalle: 'Bogotá → Medellín · Económica',
  pasajeros: 3,
  precio: '165000',
  subtotal: '495000',
};
const regreso: LineaPanel = {
  titulo: 'Vuelo de regreso · 1055',
  detalle: 'Medellín → Bogotá · Primera clase',
  pasajeros: 3,
  precio: '319500',
  subtotal: '958500',
};

@Component({
  imports: [PanelTuViaje],
  template: `<app-panel-tu-viaje [lineas]="lineas" [total]="total"
    ><button class="accion">Reservar</button></app-panel-tu-viaje
  >`,
})
class Anfitrion {
  lineas: LineaPanel[] = [ida, regreso];
  total = '1453500';
}

describe('PanelTuViaje', () => {
  const texto = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ');

  it('muestra una fila por vuelo con su subtotal y el total con formatoPesos', () => {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const filas = Array.from(el.querySelectorAll('li'));
    expect(filas.length).toBe(2);
    expect(texto(filas[0])).toContain('Vuelo de ida · 1056');
    expect(texto(filas[0])).toContain('Bogotá → Medellín · Económica');
    expect(texto(filas[0])).toContain('3 pasajeros × $ 165.000');
    expect(texto(filas[0])).toContain('$ 495.000');
    expect(texto(filas[1])).toContain('3 pasajeros × $ 319.500');
    expect(texto(filas[1])).toContain('$ 958.500');
    expect(texto(el.querySelector('.panel__total')!)).toContain('Total$ 1.453.500');
    expect(el.querySelector('h2')?.textContent).toBe('Tu viaje');
  });

  it('con un pasajero dice «1 pasajero» y proyecta la acción debajo del total', () => {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.lineas = [{ ...ida, pasajeros: 1, subtotal: '165000' }];
    fixture.componentInstance.total = '165000';
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(texto(el.querySelector('li')!)).toContain('1 pasajero × $ 165.000');
    const total = el.querySelector('.panel__total')!;
    expect(total.nextElementSibling?.className).toBe('panel__acciones');
    expect(total.nextElementSibling?.querySelector('.accion')).not.toBeNull();
  });
});
