import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { DialogoInactividad, RespuestaInactividad } from './dialogo-inactividad';

describe('DialogoInactividad', () => {
  let ref: MatDialogRef<DialogoInactividad, RespuestaInactividad>;
  let respuesta: Promise<RespuestaInactividad | undefined>;

  const contenedor = () => document.querySelector('mat-dialog-container') as HTMLElement;
  const boton = (texto: string) =>
    Array.from(contenedor().querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes(texto),
    ) as HTMLButtonElement;

  beforeEach(async () => {
    ref = TestBed.inject(MatDialog).open<DialogoInactividad, undefined, RespuestaInactividad>(
      DialogoInactividad,
      { disableClose: true, role: 'alertdialog' },
    );
    respuesta = new Promise((resolver) => ref.afterClosed().subscribe(resolver));
    await new Promise((r) => setTimeout(r, 0));
  });

  afterEach(() => ref.close());

  it('muestra el título «Tu sesión está por cerrarse» y las dos acciones', () => {
    expect(contenedor().querySelector('h2')?.textContent).toContain('Tu sesión está por cerrarse');
    expect(boton('Seguir conectado')).toBeTruthy();
    expect(boton('Cerrar sesión')).toBeTruthy();
    expect(contenedor().getAttribute('role')).toBe('alertdialog');
  });

  it('«Seguir conectado» responde «seguir»', async () => {
    boton('Seguir conectado').click();
    expect(await respuesta).toBe('seguir');
  });

  it('«Cerrar sesión» responde «cerrar»', async () => {
    boton('Cerrar sesión').click();
    expect(await respuesta).toBe('cerrar');
  });

  it('al cerrarse devuelve el foco al elemento que lo tenía antes de abrirse', async () => {
    ref.close();
    await respuesta;
    const previo = document.createElement('button');
    document.body.appendChild(previo);
    previo.focus();

    const nuevo = TestBed.inject(MatDialog).open<
      DialogoInactividad,
      undefined,
      RespuestaInactividad
    >(DialogoInactividad, { disableClose: true, role: 'alertdialog' });
    const cerrado = new Promise((resolver) => nuevo.afterClosed().subscribe(resolver));
    await new Promise((r) => setTimeout(r, 400));
    expect(document.activeElement).not.toBe(previo);
    boton('Seguir conectado').click();
    await cerrado;
    await new Promise((r) => setTimeout(r, 400));
    expect(document.activeElement).toBe(previo);
    previo.remove();
  });

  it('Escape no lo cierra: hay que elegir', async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    contenedor().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(contenedor()).toBeTruthy();
  });
});
