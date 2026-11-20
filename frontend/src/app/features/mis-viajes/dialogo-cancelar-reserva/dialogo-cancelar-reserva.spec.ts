import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { vi } from 'vitest';
import { reserva, reservaLista } from '../../../core/reservas/reservas-prueba';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { DialogoCancelarReserva, ResultadoCancelacion } from './dialogo-cancelar-reserva';

describe('DialogoCancelarReserva (HU16-V1)', () => {
  const cancelar = vi.fn();
  let dialogo: MatDialog;

  const boton = (texto: string) =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '.cdk-overlay-container mat-dialog-actions button',
      ),
    ).find((b) => b.textContent?.includes(texto));

  async function abrir() {
    const ref = dialogo.open<DialogoCancelarReserva, unknown, ResultadoCancelacion>(
      DialogoCancelarReserva,
      { data: reservaLista() },
    );
    const cerrado = vi.fn();
    ref.afterClosed().subscribe(cerrado);
    await vi.waitFor(() => expect(boton('Cancelar reserva')).toBeTruthy());
    return cerrado;
  }

  beforeEach(() => {
    cancelar.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: ReservasApiService, useValue: { cancelar } }],
    });
    dialogo = TestBed.inject(MatDialog);
  });
  afterEach(async () => {
    dialogo.closeAll();
    // El diálogo sale con una animación: hasta que no desaparece, el siguiente prueba vería sus botones.
    await vi.waitFor(() => expect(document.querySelector('mat-dialog-container')).toBeNull());
  });

  it('«Volver» cierra sin resultado y sin llamar a la API', async () => {
    const cerrado = await abrir();
    await vi.waitFor(() => {
      boton('Volver')?.click();
      expect(cerrado).toHaveBeenCalled();
    });
    expect(cerrado.mock.calls[0][0]).toBeFalsy();
    expect(cancelar).not.toHaveBeenCalled();
  });

  it('al confirmar cierra con la reserva cancelada', async () => {
    const cancelada = reserva({ etiqueta: 'CANCELADA', puedeCancelar: false });
    cancelar.mockResolvedValue(cancelada);
    const cerrado = await abrir();
    boton('Cancelar reserva')!.click();
    await vi.waitFor(() =>
      expect(cerrado).toHaveBeenCalledWith({ tipo: 'cancelada', reserva: cancelada }),
    );
    expect(cancelar).toHaveBeenCalledWith('3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b');
  });

  it('RESERVA_VENCIDA cierra con el mensaje del servidor', async () => {
    const mensaje = 'La reserva R000123 ya venció. Ya no se puede cancelar.';
    cancelar.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { codigo: 'RESERVA_VENCIDA', mensaje } }),
    );
    const cerrado = await abrir();
    boton('Cancelar reserva')!.click();
    await vi.waitFor(() => expect(cerrado).toHaveBeenCalledWith({ tipo: 'vencida', mensaje }));
  });

  it('otro error se ve dentro del diálogo, que sigue abierto y se puede reintentar', async () => {
    cancelar.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: {
          codigo: 'RESERVA_NO_CANCELABLE',
          mensaje: 'La reserva R000123 ya está cancelada.',
        },
      }),
    );
    const cerrado = await abrir();
    boton('Cancelar reserva')!.click();
    await vi.waitFor(() =>
      expect(document.querySelector('.cdk-overlay-container')!.textContent).toContain(
        'La reserva R000123 ya está cancelada.',
      ),
    );
    expect(cerrado).not.toHaveBeenCalled();
    expect(boton('Cancelar reserva')!.disabled).toBe(false);
  });

  it('mientras procesa el botón queda deshabilitado y no envía dos veces', async () => {
    let resolver!: (r: unknown) => void;
    cancelar.mockReturnValue(new Promise((r) => (resolver = r)));
    await abrir();
    const b = boton('Cancelar reserva')!;
    b.click();
    b.click();
    await vi.waitFor(() => expect(boton('Cancelando')!.disabled).toBe(true));
    expect(cancelar).toHaveBeenCalledTimes(1);
    resolver(reserva());
  });
});
