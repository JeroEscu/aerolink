import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AccesoLayout } from './acceso-layout';

@Component({
  imports: [AccesoLayout],
  template: `
    <app-acceso-layout titular="Vuela con calma" texto="Reserva y compra en un solo lugar">
      <form><input aria-label="Usuario" /></form>
    </app-acceso-layout>
  `,
})
class Anfitrion {}

describe('AccesoLayout', () => {
  let fixture: ComponentFixture<Anfitrion>;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
  });

  it('tiene un solo enlace, hacia el inicio, con su nombre accesible', () => {
    const enlaces = el().querySelectorAll('a');
    expect(enlaces.length).toBe(1);
    expect(enlaces[0].getAttribute('href')).toBe('/');
    expect(enlaces[0].getAttribute('aria-label')).toBe('Ir al inicio de Aerolink');
  });

  it('el logotipo es decorativo: el nombre lo da el enlace', () => {
    expect(el().querySelector('a img')?.getAttribute('alt')).toBe('');
  });

  it('el enlace envuelve el logotipo, el titular y el texto, dentro del panel de marca', () => {
    const enlace = el().querySelector('aside.acceso__marca a')!;
    expect(enlace.querySelector('img')).not.toBeNull();
    expect(enlace.textContent).toContain('Vuela con calma');
    expect(enlace.textContent).toContain('Reserva y compra en un solo lugar');
  });

  it('el formulario proyectado queda fuera del enlace', () => {
    expect(el().querySelector('a input')).toBeNull();
    expect(el().querySelector('.acceso__formulario input')).not.toBeNull();
  });
});
