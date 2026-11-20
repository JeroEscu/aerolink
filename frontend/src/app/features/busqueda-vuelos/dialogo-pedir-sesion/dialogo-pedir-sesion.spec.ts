import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { SesionService } from '../../../core/sesion/sesion.service';
import { DialogoPedirSesion } from './dialogo-pedir-sesion';

describe('DialogoPedirSesion (HU15-V3)', () => {
  const URL_RESUMEN = '/vuelos?viaje=SOLO_IDA&ida=1001&claseIda=PRIMERA&pasajeros=2';
  let dialogo: MatDialog;
  let navegar: ReturnType<typeof vi.spyOn>;

  const botones = () =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button'));
  const boton = (texto: string) => botones().find((b) => b.textContent?.trim() === texto)!;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue(URL_RESUMEN);
    navegar = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    dialogo = TestBed.inject(MatDialog);
    dialogo.open(DialogoPedirSesion);
    await new Promise((resolver) => setTimeout(resolver, 0));
  });

  afterEach(() => dialogo.closeAll());

  it('ofrece «Cancelar», «Crear cuenta» e «Iniciar sesión»', () => {
    expect(botones().map((b) => b.textContent?.trim())).toEqual([
      'Cancelar',
      'Crear cuenta',
      'Iniciar sesión',
    ]);
    expect(document.querySelector('h2')?.textContent).toContain('Inicia sesión para continuar');
    expect(document.body.textContent).not.toContain('carrito');
  });

  it('«Iniciar sesión» guarda la URL del resumen y va al inicio de sesión', () => {
    boton('Iniciar sesión').click();
    expect(TestBed.inject(SesionService).volverTrasEntrar()).toBe(URL_RESUMEN);
    expect(navegar).toHaveBeenCalledWith('/iniciar-sesion');
  });

  it('«Crear cuenta» guarda la URL del resumen y va al registro', () => {
    boton('Crear cuenta').click();
    expect(TestBed.inject(SesionService).volverTrasEntrar()).toBe(URL_RESUMEN);
    expect(navegar).toHaveBeenCalledWith('/registro');
  });

  it('«Cancelar» cierra sin guardar nada ni navegar', () => {
    boton('Cancelar').click();
    expect(TestBed.inject(SesionService).volverTrasEntrar()).toBeNull();
    expect(navegar).not.toHaveBeenCalled();
  });
});
