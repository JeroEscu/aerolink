import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';
import { FilaVuelo } from '../../../core/modelos/vuelo';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import { DialogoCancelarVuelo } from './dialogo-cancelar-vuelo';

const fila: FilaVuelo = {
  codigo: 1011,
  origen: 'Pereira',
  destino: 'Bogotá',
  tipo: 'NACIONAL',
  salida: { instante: 'x', fecha: '30/10/2026', hora: '07:00', ciudad: 'Pereira', zona: 'UTC-5' },
  estado: 'PROGRAMADO',
  costoEconomica: 210000,
  costoPrimera: 480000,
  puerta: null,
  cupos: { PRIMERA: 25, ECONOMICA: 125 },
  promocion: null,
  tieneVentas: false,
  version: 3,
};

const error409 = (codigo: string, mensaje: string) =>
  new HttpErrorResponse({
    status: 409,
    error: { estadoHttp: 409, codigo, mensaje },
  });

describe('DialogoCancelarVuelo', () => {
  const cancelar = vi.fn();
  const close = vi.fn();

  beforeEach(() => {
    cancelar.mockReset();
    close.mockReset();
  });

  function crear() {
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { fila } },
        { provide: MatDialogRef, useValue: { close } },
        { provide: VuelosApiService, useValue: { cancelar } },
      ],
    });
    const fixture = TestBed.createComponent(DialogoCancelarVuelo);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const boton = (t: string) =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes(t));
    const asentar = async () => {
      await new Promise((r) => setTimeout(r, 0));
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { el, boton, asentar };
  }

  it('HU11-V1: resumen, las tres consecuencias y sin pedir motivo', () => {
    const { el } = crear();
    const t = el.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(t).toContain('¿Cancelar el vuelo 1011?');
    expect(t).toContain('Pereira → Bogotá');
    expect(t).toContain('30/10/2026 · 07:00 · Pereira, UTC-5 · Código 1011');
    expect(t).toContain('no se elimina');
    expect(t).toContain('búsqueda');
    expect(t).toContain('promociones');
    expect(t).toContain('No hace falta escribir un motivo');
    expect(el.querySelector('input, textarea')).toBeNull();
  });

  it('confirmar envía código y versión de la fila y cierra con el resultado', async () => {
    const resultado = { codigo: 1011, estado: 'CANCELADO', version: 4, promocionesDesactivadas: 0 };
    cancelar.mockResolvedValue(resultado);
    const { boton, asentar } = crear();
    boton('Cancelar vuelo')?.click();
    await asentar();
    expect(cancelar).toHaveBeenCalledWith(1011, 3);
    expect(close).toHaveBeenCalledWith(resultado);
  });

  it('VUELO_MODIFICADO: mensaje dentro del diálogo y «Recargar lista» cierra con recargar', async () => {
    cancelar.mockRejectedValue(error409('VUELO_MODIFICADO', 'El vuelo cambió, recarga'));
    const { el, boton, asentar } = crear();
    boton('Cancelar vuelo')?.click();
    await asentar();
    expect(el.textContent).toContain('El vuelo cambió, recarga.');
    expect(boton('Cancelar vuelo')).toBeUndefined();
    boton('Recargar lista')?.click();
    expect(close).toHaveBeenCalledWith('recargar');
  });

  it('VUELO_CON_VENTAS: muestra el mensaje y «Volver a la lista» recarga', async () => {
    cancelar.mockRejectedValue(
      error409('VUELO_CON_VENTAS', 'Este vuelo tiene ventas o reservas vigentes.'),
    );
    const { el, boton, asentar } = crear();
    boton('Cancelar vuelo')?.click();
    await asentar();
    expect(el.textContent).toContain('Este vuelo tiene ventas o reservas vigentes.');
    boton('Volver a la lista')?.click();
    expect(close).toHaveBeenCalledWith('recargar');
  });

  it('error de red: mensaje y se puede reintentar; volver cierra sin resultado', async () => {
    cancelar.mockRejectedValue(
      new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }),
    );
    const { el, boton, asentar } = crear();
    boton('Cancelar vuelo')?.click();
    await asentar();
    expect(el.textContent).toContain('No hay conexión con el servidor.');
    expect(boton('Reintentar')).toBeTruthy();
    boton('Volver a la lista')?.click();
    expect(close).toHaveBeenCalledWith(undefined);
  });
});
