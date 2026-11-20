import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { vi } from 'vitest';
import { DialogoReservaVencida } from './dialogo-reserva-vencida';

const MENSAJE =
  'La reserva R000042 ya venció. Superó su plazo de pago (17/11/2026 a las 09:41). Ya no se puede cancelar.';

describe('DialogoReservaVencida (HU16-V3)', () => {
  let dialogo: MatDialog;

  const botones = () =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '.cdk-overlay-container mat-dialog-actions button',
      ),
    );

  beforeEach(() => {
    dialogo = TestBed.inject(MatDialog);
  });
  afterEach(async () => {
    dialogo.closeAll();
    // El diálogo sale con una animación: hasta que no desaparece, el siguiente prueba vería sus botones.
    await vi.waitFor(() => expect(document.querySelector('mat-dialog-container')).toBeNull());
  });

  it('muestra el título y el texto del servidor, sin mencionar el historial, con solo «Entendido»', async () => {
    dialogo.open(DialogoReservaVencida, { data: { mensaje: MENSAJE } });
    await vi.waitFor(() => expect(botones().length).toBe(1));
    await vi.waitFor(() =>
      expect(document.querySelector('.cdk-overlay-container')!.textContent).toContain(MENSAJE),
    );
    const contenedor = document.querySelector('.cdk-overlay-container')!;
    expect(contenedor.querySelector('h2')?.textContent).toBe('La reserva ya venció');
    expect(contenedor.textContent).toContain(MENSAJE);
    expect(contenedor.textContent).not.toContain('istorial');
    expect(botones()[0].textContent?.trim()).toBe('Entendido');
  });

  it('«Entendido» cierra con true', async () => {
    const cerrado = vi.fn();
    dialogo
      .open(DialogoReservaVencida, { data: { mensaje: MENSAJE } })
      .afterClosed()
      .subscribe(cerrado);
    await vi.waitFor(() => expect(botones().length).toBe(1));
    await vi.waitFor(() => {
      botones()[0]?.click();
      expect(cerrado).toHaveBeenCalledWith(true);
    });
  });
});
