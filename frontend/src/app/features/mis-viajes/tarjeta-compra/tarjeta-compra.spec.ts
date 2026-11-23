import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { CompraLista } from '../../../core/modelos/reserva';
import { compraLista } from '../../../core/reservas/reservas-prueba';
import { TarjetaCompra } from './tarjeta-compra';

@Component({
  imports: [TarjetaCompra],
  template: '<app-tarjeta-compra [compra]="compra" (cancelar)="alCancelar()" />',
})
class Anfitrion {
  compra: CompraLista = compraLista();
  alCancelar = vi.fn();
}

describe('TarjetaCompra (HU19-V2, HU18)', () => {
  function crear(compra: CompraLista) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.compra = compra;
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, texto: (el.textContent ?? '').replace(/\s+/g, ' ') };
  }

  it('cancelable: muestra «Cancelar compra» con su nombre accesible y emite al pulsarlo', () => {
    const { fixture, el, texto } = crear(compraLista({ cancelable: true }));
    const boton = el.querySelector<HTMLButtonElement>('button')!;
    expect(boton.textContent).toContain('Cancelar compra');
    expect(boton.getAttribute('aria-label')).toBe('Cancelar compra R000200');
    expect(texto).not.toContain('No se puede cancelar');
    boton.click();
    expect(fixture.componentInstance.alCancelar).toHaveBeenCalledTimes(1);
  });

  it('no cancelable: sin botón y con el motivo', () => {
    const { el, texto } = crear(compraLista({ cancelable: false }));
    expect(el.querySelector('button')).toBeNull();
    expect(texto).toContain('No se puede cancelar: el vuelo sale en menos de 1 hora.');
  });
});
