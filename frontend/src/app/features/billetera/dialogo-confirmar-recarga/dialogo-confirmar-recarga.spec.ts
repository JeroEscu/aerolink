import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';
import { Tarjeta } from '../../../core/modelos/billetera';
import { DialogoConfirmarRecarga } from './dialogo-confirmar-recarga';

const tarjeta: Tarjeta = {
  id: 't1',
  tipo: 'DEBITO',
  ultimos4: '4417',
  titular: 'Camila Restrepo',
  vencimiento: '2028-08',
  vencida: false,
  saldo: '1485000',
};

describe('DialogoConfirmarRecarga', () => {
  const close = vi.fn();

  async function abrir() {
    close.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { tarjeta, monto: 200000 } },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(DialogoConfirmarRecarga);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('muestra tarjeta, monto, saldo actual y saldo resultante (HU21-V2)', async () => {
    const el = await abrir();
    const fila = (etiqueta: string) =>
      Array.from(el.querySelectorAll('.fila'))
        .find((f) => f.querySelector('dt')?.textContent?.trim() === etiqueta)
        ?.querySelector('dd')
        ?.textContent?.trim();
    expect(el.querySelector('h2')?.textContent).toContain('Confirmar recarga');
    expect(fila('Tarjeta')).toBe('Débito •••• 4417');
    expect(fila('Monto a recargar')).toBe('+ $ 200.000');
    expect(fila('Saldo actual')).toBe('$ 1.485.000');
    expect(fila('Saldo resultante')).toBe('$ 1.685.000');
  });

  it('«Cancelar» cierra con false y «Confirmar recarga» con true; el foco inicial es «Cancelar»', async () => {
    const el = await abrir();
    const botones = Array.from(el.querySelectorAll<HTMLButtonElement>('button'));
    expect(botones.map((b) => b.textContent?.trim())).toEqual(['Cancelar', 'Confirmar recarga']);
    expect(botones[0].hasAttribute('cdkFocusInitial')).toBe(true);
    botones[0].click();
    expect(close).toHaveBeenLastCalledWith(false);
    botones[1].click();
    expect(close).toHaveBeenLastCalledWith(true);
  });
});
