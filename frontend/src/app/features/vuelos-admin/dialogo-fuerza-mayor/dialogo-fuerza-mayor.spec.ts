import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog } from '@angular/material/dialog';
import { vi } from 'vitest';
import { FilaVuelo } from '../../../core/modelos/vuelo';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import { DialogoFuerzaMayor } from './dialogo-fuerza-mayor';

const fila: FilaVuelo = {
  codigo: 1005,
  origen: 'Bogotá',
  destino: 'Medellín',
  tipo: 'NACIONAL',
  salida: { instante: 'x', fecha: '31/10/2026', hora: '14:20', ciudad: 'Bogotá', zona: 'UTC-5' },
  estado: 'PROGRAMADO',
  costoEconomica: 185000,
  costoPrimera: 410000,
  puerta: 'C1',
  cupos: { PRIMERA: 14, ECONOMICA: 61 },
  promocion: null,
  tieneVentas: true,
  version: 2,
};

describe('DialogoFuerzaMayor', () => {
  const ventas = vi.fn();

  function crear() {
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { fila } },
        { provide: VuelosApiService, useValue: { ventas } },
      ],
    });
    const fixture = TestBed.createComponent(DialogoFuerzaMayor);
    const el = fixture.nativeElement as HTMLElement;
    const asentar = async () => {
      await new Promise((r) => setTimeout(r, 0));
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const texto = () => (el.textContent ?? '').replace(/\s+/g, ' ');
    const boton = (t: string) =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes(t));
    fixture.detectChanges();
    return { el, asentar, texto, boton };
  }

  beforeEach(() => ventas.mockReset());

  it('B4.1: muestra los conteos, con «Cancelar por fuerza mayor» activo y sin el aviso de iteración', async () => {
    ventas.mockResolvedValue({ tiquetesPagados: 175, reservasSinPagar: 6 });
    const { asentar, texto, boton } = crear();
    expect(boton('Cancelar por fuerza mayor')?.disabled).toBe(true);
    await asentar();
    expect(ventas).toHaveBeenCalledWith(1005);
    expect(texto()).toContain('Cancelar por fuerza mayor el vuelo 1005');
    expect(texto()).toContain('175 tiquetes pagados');
    expect(texto()).toContain('6 reservas sin pagar');
    expect(texto()).not.toContain('siguiente iteración');
    expect(boton('Cancelar por fuerza mayor')?.disabled).toBe(false);
    expect(boton('Volver a la lista')?.disabled).toBe(false);
  });

  describe('al cerrar', () => {
    async function abrir() {
      TestBed.configureTestingModule({
        providers: [{ provide: VuelosApiService, useValue: { ventas } }],
      });
      const ref = TestBed.inject(MatDialog).open<DialogoFuerzaMayor, unknown, number>(
        DialogoFuerzaMayor,
        { data: { fila } },
      );
      const cerrado = vi.fn();
      ref.afterClosed().subscribe(cerrado);
      await new Promise((r) => setTimeout(r, 50));
      const boton = (t: string) =>
        Array.from(document.querySelectorAll<HTMLButtonElement>('mat-dialog-container button')).find(
          (b) => b.textContent?.includes(t),
        );
      return { boton, cerrado };
    }

    it('B4.2: «Cancelar por fuerza mayor» devuelve el código del vuelo', async () => {
      ventas.mockResolvedValue({ tiquetesPagados: 3, reservasSinPagar: 0 });
      const { boton, cerrado } = await abrir();
      boton('Cancelar por fuerza mayor')?.click();
      await vi.waitFor(() => expect(cerrado).toHaveBeenCalled());
      expect(cerrado).toHaveBeenCalledWith(1005);
    });

    it('B4.2: «Volver a la lista» no devuelve nada', async () => {
      ventas.mockResolvedValue({ tiquetesPagados: 3, reservasSinPagar: 0 });
      const { boton, cerrado } = await abrir();
      boton('Volver a la lista')?.click();
      await vi.waitFor(() => expect(cerrado).toHaveBeenCalled());
      expect(typeof cerrado.mock.calls[0][0]).not.toBe('number');
    });

    it('con error al consultar las ventas, la acción sigue inactiva', async () => {
      ventas.mockRejectedValueOnce(
        new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }),
      );
      const { boton } = await abrir();
      expect(boton('Cancelar por fuerza mayor')?.disabled).toBe(true);
    });
  });

  it('singular en los conteos de uno', async () => {
    ventas.mockResolvedValue({ tiquetesPagados: 1, reservasSinPagar: 1 });
    const { asentar, texto } = crear();
    await asentar();
    expect(texto()).toContain('1 tiquete pagado');
    expect(texto()).toContain('1 reserva sin pagar');
  });

  it('mientras carga muestra progreso', () => {
    let resolver: (v: { tiquetesPagados: number; reservasSinPagar: number }) => void = () =>
      undefined;
    ventas.mockReturnValue(new Promise((r) => (resolver = r)));
    const { el } = crear();
    expect(el.querySelector('mat-progress-bar')).not.toBeNull();
    resolver({ tiquetesPagados: 0, reservasSinPagar: 0 });
  });

  it('error de red: mensaje y reintentar', async () => {
    ventas.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }),
    );
    const { asentar, texto, boton } = crear();
    await asentar();
    expect(texto()).toContain('No se pudieron consultar las ventas');
    ventas.mockResolvedValue({ tiquetesPagados: 2, reservasSinPagar: 0 });
    boton('Reintentar')?.click();
    await asentar();
    expect(texto()).toContain('2 tiquetes pagados');
  });
});
