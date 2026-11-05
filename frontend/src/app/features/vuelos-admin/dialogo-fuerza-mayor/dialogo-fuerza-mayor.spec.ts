import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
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

  it('B2.6: muestra los conteos, deja inactivo «Cancelar por fuerza mayor» y avisa que llega después', async () => {
    ventas.mockResolvedValue({ tiquetesPagados: 175, reservasSinPagar: 6 });
    const { asentar, texto, boton } = crear();
    await asentar();
    expect(ventas).toHaveBeenCalledWith(1005);
    expect(texto()).toContain('Cancelar por fuerza mayor el vuelo 1005');
    expect(texto()).toContain('175 tiquetes pagados');
    expect(texto()).toContain('6 reservas sin pagar');
    expect(texto()).toContain('llega en la siguiente iteración');
    expect(boton('Cancelar por fuerza mayor')?.disabled).toBe(true);
    expect(boton('Volver a la lista')?.disabled).toBe(false);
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
