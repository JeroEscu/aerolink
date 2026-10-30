import { TestBed } from '@angular/core/testing';
import { EstadoVuelo } from '../../core/modelos/vuelo';
import { InsigniaVuelo } from './insignia-vuelo';

describe('InsigniaVuelo', () => {
  function mostrar(estado: EstadoVuelo): HTMLElement {
    const fixture = TestBed.createComponent(InsigniaVuelo);
    fixture.componentRef.setInput('estado', estado);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it.each([
    ['PROGRAMADO', 'schedule'],
    ['REALIZADO', 'check_circle'],
    ['CANCELADO', 'block'],
  ] as [EstadoVuelo, string][])(
    '%s muestra su texto y su icono, no solo el color',
    (estado, icono) => {
      const el = mostrar(estado);
      expect(el.textContent).toContain(estado);
      expect(el.querySelector('mat-icon')?.textContent?.trim()).toBe(icono);
      expect(el.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
      expect(el.classList).toContain(`insignia--${estado.toLowerCase()}`);
    },
  );
});
