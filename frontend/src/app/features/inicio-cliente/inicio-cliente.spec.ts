import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { vi } from 'vitest';
import { SesionService } from '../../core/sesion/sesion.service';
import { InicioCliente, MENSAJE_FOTO_NO_GUARDADA } from './inicio-cliente';

describe('InicioCliente', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('muestra el título y el aviso de la siguiente iteración', async () => {
    const fixture = TestBed.createComponent(InicioCliente);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Inicio del cliente');
    expect(el.querySelector('[role="note"]')?.textContent).toContain('siguiente iteración');
  });

  it('sin aviso pendiente no abre ningún mensaje', () => {
    const abrir = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
    TestBed.createComponent(InicioCliente);
    expect(abrir).not.toHaveBeenCalled();
  });

  it('HU-1.7: si la foto no se guardó, avisa una sola vez', () => {
    const abrir = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
    const sesion = TestBed.inject(SesionService);
    sesion.fotoNoGuardada.set(true);

    TestBed.createComponent(InicioCliente);
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(abrir.mock.calls[0][0]).toBe(MENSAJE_FOTO_NO_GUARDADA);
    expect(sesion.fotoNoGuardada()).toBe(false);

    TestBed.createComponent(InicioCliente);
    expect(abrir).toHaveBeenCalledTimes(1);
  });
});
