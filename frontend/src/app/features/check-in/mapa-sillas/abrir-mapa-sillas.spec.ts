import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { viajeroCheckin } from '../../../core/check-in/check-in-prueba';
import { AbrirMapaSillas, CONSULTA_ESCRITORIO } from './abrir-mapa-sillas';
import { DatosMapaSillas, MapaSillas } from './mapa-sillas';

describe('AbrirMapaSillas (HU24-V1: diálogo en escritorio, hoja inferior en móvil)', () => {
  const datos: DatosMapaSillas = {
    token: 't',
    viajero: viajeroCheckin(),
    vuelo: 'Vuelo 1032 · Pereira → Bogotá',
  };
  const abrirDialogo = vi.fn();
  const abrirHoja = vi.fn();
  const isMatched = vi.fn();

  beforeEach(() => {
    abrirDialogo.mockReset().mockReturnValue({ afterClosed: () => of({ tipo: 'USADO' }) });
    abrirHoja.mockReset().mockReturnValue({ afterDismissed: () => of(undefined) });
    isMatched.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: { open: abrirDialogo } },
        { provide: MatBottomSheet, useValue: { open: abrirHoja } },
        { provide: BreakpointObserver, useValue: { isMatched } },
      ],
    });
  });

  it('desde 600 px abre un diálogo con foco en el título y devuelve su resultado', async () => {
    isMatched.mockReturnValue(true);
    const resultado = await TestBed.inject(AbrirMapaSillas).abrir(datos);
    expect(isMatched).toHaveBeenCalledWith(CONSULTA_ESCRITORIO);
    expect(abrirDialogo).toHaveBeenCalledWith(
      MapaSillas,
      expect.objectContaining({ data: datos, autoFocus: '.mapa__titulo', restoreFocus: true }),
    );
    expect(abrirHoja).not.toHaveBeenCalled();
    expect(resultado).toEqual({ tipo: 'USADO' });
  });

  it('debajo de 600 px abre una hoja inferior', async () => {
    isMatched.mockReturnValue(false);
    const resultado = await TestBed.inject(AbrirMapaSillas).abrir(datos);
    expect(abrirHoja).toHaveBeenCalledWith(
      MapaSillas,
      expect.objectContaining({
        data: datos,
        autoFocus: '.mapa__titulo',
        ariaLabel: 'Cambiar silla',
      }),
    );
    expect(abrirDialogo).not.toHaveBeenCalled();
    expect(resultado).toBeUndefined();
  });
});
