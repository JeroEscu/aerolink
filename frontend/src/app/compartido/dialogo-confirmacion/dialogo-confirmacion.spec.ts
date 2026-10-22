import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';
import { DatosDialogoConfirmacion, DialogoConfirmacion } from './dialogo-confirmacion';

describe('DialogoConfirmacion', () => {
  let dialogo: MatDialog;

  const enOverlay = <T extends HTMLElement = HTMLElement>(selector: string) =>
    document.querySelector<T>(`.cdk-overlay-container ${selector}`);
  const boton = (texto: string) =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '.cdk-overlay-container mat-dialog-actions button',
      ),
    ).find((b) => b.textContent?.trim() === texto);

  async function abrir(datos: Partial<DatosDialogoConfirmacion> = {}) {
    const ref: MatDialogRef<DialogoConfirmacion, boolean> = dialogo.open(DialogoConfirmacion, {
      data: {
        titulo: '¿Eliminar a ana@aerolink.com?',
        mensaje: 'Texto.',
        accion: 'Eliminar',
        ...datos,
      },
    });
    const cerrado = vi.fn();
    ref.afterClosed().subscribe(cerrado);
    await new Promise((resolver) => setTimeout(resolver, 0));
    return { ref, cerrado };
  }

  beforeEach(() => {
    dialogo = TestBed.inject(MatDialog);
  });

  afterEach(() => dialogo.closeAll());

  it('muestra el título, el mensaje y los botones «Cancelar» y la acción', async () => {
    await abrir();
    expect(enOverlay('h2')?.textContent).toContain('¿Eliminar a ana@aerolink.com?');
    expect(enOverlay('mat-dialog-content')?.textContent).toContain('Texto.');
    expect(boton('Cancelar')).toBeTruthy();
    expect(boton('Eliminar')).toBeTruthy();
  });

  it('el foco pasa al diálogo al abrirse', async () => {
    await abrir();
    await vi.waitFor(() =>
      expect(enOverlay('mat-dialog-container')?.contains(document.activeElement)).toBe(true),
    );
  });

  it('confirmar cierra con true', async () => {
    const { cerrado } = await abrir();
    boton('Eliminar')?.click();
    await vi.waitFor(() => expect(cerrado).toHaveBeenCalledWith(true));
  });

  it('cancelar cierra con false', async () => {
    const { cerrado } = await abrir();
    boton('Cancelar')?.click();
    await vi.waitFor(() => expect(cerrado).toHaveBeenCalledWith(false));
  });

  it('una acción destructiva lleva la clase de error; las demás no', async () => {
    await abrir({ destructiva: true });
    expect(boton('Eliminar')?.classList.contains('accion-destructiva')).toBe(true);
    dialogo.closeAll();
    await abrir({ accion: 'Reactivar', destructiva: false });
    expect(boton('Reactivar')?.classList.contains('accion-destructiva')).toBe(false);
  });
});
