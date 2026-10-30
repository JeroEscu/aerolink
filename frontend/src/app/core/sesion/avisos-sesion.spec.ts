import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { vi } from 'vitest';
import {
  MENSAJE_CUENTA_ACTIVA,
  MENSAJE_CUENTA_ACTIVA_SIN_FOTO,
  MENSAJE_FOTO_NO_GUARDADA,
  mostrarAvisosDeSesion,
} from './avisos-sesion';
import { SesionService } from './sesion.service';

describe('mostrarAvisosDeSesion', () => {
  let sesion: SesionService;
  let abrir: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    abrir = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatSnackBar, useValue: { open: abrir } },
      ],
    });
    sesion = TestBed.inject(SesionService);
  });

  const ejecutar = () => TestBed.runInInjectionContext(() => mostrarAvisosDeSesion());

  it('no muestra nada sin avisos pendientes', () => {
    ejecutar();
    expect(abrir).not.toHaveBeenCalled();
  });

  it('cliente cuyo registro dejó la foto sin guardar: avisa una sola vez', () => {
    sesion.fotoNoGuardada.set(true);
    ejecutar();
    ejecutar();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(abrir.mock.calls[0][0]).toBe(MENSAJE_FOTO_NO_GUARDADA);
  });

  it('administrador que activó su cuenta: avisa, con o sin foto', () => {
    sesion.cuentaActivada.set(true);
    ejecutar();
    expect(abrir.mock.calls[0][0]).toBe(MENSAJE_CUENTA_ACTIVA);
    sesion.cuentaActivada.set(true);
    sesion.fotoNoGuardada.set(true);
    ejecutar();
    expect(abrir.mock.calls[1][0]).toBe(MENSAJE_CUENTA_ACTIVA_SIN_FOTO);
    expect(sesion.cuentaActivada()).toBe(false);
    expect(sesion.fotoNoGuardada()).toBe(false);
  });
});
