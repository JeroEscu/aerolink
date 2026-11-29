import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { EspacioBurbujasService } from '../../core/burbujas/espacio-burbujas.service';
import { AccionFija } from './accion-fija';

@Component({
  imports: [AccionFija],
  template: `
    @if (visible()) {
      <div appAccionFija [style.position]="posicion()">Guardar</div>
    }
  `,
})
class Anfitrion {
  readonly visible = signal(true);
  readonly posicion = signal('sticky');
}

describe('AccionFija', () => {
  let fixture: ComponentFixture<Anfitrion>;
  let espacio: EspacioBurbujasService;

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(72);
    fixture = TestBed.createComponent(Anfitrion);
    espacio = TestBed.inject(EspacioBurbujasService);
  });

  afterEach(() => vi.restoreAllMocks());

  it('publica el alto de la barra fija y lo limpia al quitarla', async () => {
    fixture.detectChanges();
    expect(espacio.altoAccionFija()).toBe(72);

    fixture.componentInstance.visible.set(false);
    fixture.detectChanges();
    expect(espacio.altoAccionFija()).toBe(0);
  });

  it('publica 0 si la barra volvió al flujo normal (position: static)', async () => {
    fixture.componentInstance.posicion.set('static');
    fixture.detectChanges();
    expect(espacio.altoAccionFija()).toBe(0);

    fixture.componentInstance.posicion.set('fixed');
    fixture.detectChanges();
    window.dispatchEvent(new Event('resize'));
    expect(espacio.altoAccionFija()).toBe(72);
  });

  it('con varias barras toma la más alta', () => {
    const a = Symbol('a');
    const b = Symbol('b');
    espacio.publicar(a, 40);
    espacio.publicar(b, 90);
    expect(espacio.altoAccionFija()).toBe(90);
    espacio.retirar(b);
    expect(espacio.altoAccionFija()).toBe(40);
    espacio.retirar(a);
    expect(espacio.altoAccionFija()).toBe(0);
  });
});
