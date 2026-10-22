import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { SelectorAcceso } from './selector-acceso';

@Component({ imports: [SelectorAcceso], template: '<app-selector-acceso seleccion="registro" />' })
class Anfitrion {}

describe('SelectorAcceso', () => {
  let fixture: ComponentFixture<Anfitrion>;
  let navegar: ReturnType<typeof vi.spyOn>;

  const botones = () =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
    );

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
  });

  it('muestra las dos opciones y marca la actual', () => {
    expect(botones().map((b) => b.textContent?.trim())).toEqual(['Iniciar sesión', 'Registrarse']);
    const marcado = (b: HTMLButtonElement) =>
      b.getAttribute('aria-pressed') ?? b.getAttribute('aria-checked');
    expect(marcado(botones()[1])).toBe('true');
    expect(marcado(botones()[0])).toBe('false');
  });

  it('navega a iniciar sesión al elegirla', async () => {
    botones()[0].click();
    await fixture.whenStable();
    expect(navegar).toHaveBeenCalledWith('/iniciar-sesion');
  });

  it('no navega al pulsar la opción ya elegida', async () => {
    botones()[1].click();
    await fixture.whenStable();
    expect(navegar).not.toHaveBeenCalled();
  });
});
