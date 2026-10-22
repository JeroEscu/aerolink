import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { SesionService } from '../../core/sesion/sesion.service';
import {
  MENSAJE_CUENTA_ACTIVA,
  MENSAJE_CUENTA_ACTIVA_SIN_FOTO,
  PanelAdministrador,
} from './panel-administrador';

describe('PanelAdministrador', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('muestra el título y el aviso de la siguiente iteración', async () => {
    const fixture = TestBed.createComponent(PanelAdministrador);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Panel del administrador');
    expect(el.querySelector('[role="note"]')?.textContent).toContain('siguiente iteración');
  });

  it('sin activación reciente no muestra ningún aviso', () => {
    const abrir = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
    TestBed.createComponent(PanelAdministrador);
    expect(abrir).not.toHaveBeenCalled();
  });

  it('HU-7.1: tras activar la cuenta avisa «Tu cuenta quedó activa.» una sola vez', () => {
    const sesion = TestBed.inject(SesionService);
    sesion.cuentaActivada.set(true);
    const abrir = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
    TestBed.createComponent(PanelAdministrador);
    expect(abrir).toHaveBeenCalledWith(MENSAJE_CUENTA_ACTIVA, 'Entendido', expect.anything());
    expect(sesion.cuentaActivada()).toBe(false);
    TestBed.createComponent(PanelAdministrador);
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it('HU-7.6: con la foto no guardada, el aviso lo dice', () => {
    const sesion = TestBed.inject(SesionService);
    sesion.cuentaActivada.set(true);
    sesion.fotoNoGuardada.set(true);
    const abrir = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
    TestBed.createComponent(PanelAdministrador);
    expect(abrir).toHaveBeenCalledWith(
      MENSAJE_CUENTA_ACTIVA_SIN_FOTO,
      'Entendido',
      expect.anything(),
    );
    expect(sesion.fotoNoGuardada()).toBe(false);
  });
});
