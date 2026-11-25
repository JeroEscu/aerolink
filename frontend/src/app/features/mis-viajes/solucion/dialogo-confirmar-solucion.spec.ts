import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { vi } from 'vitest';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import {
  DatosDialogoConfirmarSolucion,
  DialogoConfirmarSolucion,
  ResultadoDialogoSolucion,
} from './dialogo-confirmar-solucion';

const datos: DatosDialogoConfirmarSolucion = {
  idReserva: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b',
  codigoReserva: 'R000500',
  soluciones: [
    { idTiquete: 't1', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1021 },
    { idTiquete: 't2', tipo: 'REPROGRAMAR', codigoVueloNuevo: 1021 },
    { idTiquete: 't3', tipo: 'REINTEGRAR' },
  ],
  resumen: {
    total: 3,
    resueltos: 3,
    pendientes: 0,
    menorSinUnificar: false,
    reprogramados: 2,
    reubicados: 0,
    reintegrados: 1,
    totalReintegrado: '180000',
    cuposUsados: [{ codigo: 1021, ECONOMICA: 2, PRIMERA: 0 }],
    reservasNuevas: 1,
  },
  tarjeta: 'Débito •••• 4417',
};

describe('DialogoConfirmarSolucion (clarificación 5)', () => {
  const confirmarSolucion = vi.fn();
  let dialogo: MatDialog;

  const contenedor = () => document.querySelector('.cdk-overlay-container')!;
  const texto = () => (contenedor().textContent ?? '').replace(/\s+/g, ' ');
  const boton = (t: string) =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '.cdk-overlay-container mat-dialog-actions button',
      ),
    ).find((b) => b.textContent?.includes(t))!;

  async function abrir(d: DatosDialogoConfirmarSolucion = datos) {
    const ref = dialogo.open<
      DialogoConfirmarSolucion,
      DatosDialogoConfirmarSolucion,
      ResultadoDialogoSolucion
    >(DialogoConfirmarSolucion, { data: d });
    const cerrado = vi.fn();
    ref.afterClosed().subscribe(cerrado);
    await vi.waitFor(() => expect(boton('Confirmar')).toBeTruthy());
    return { ref, cerrado };
  }

  beforeEach(() => {
    confirmarSolucion.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: ReservasApiService, useValue: { confirmarSolucion } }],
    });
    dialogo = TestBed.inject(MatDialog);
  });

  afterEach(async () => {
    dialogo.closeAll();
    await vi.waitFor(() => expect(document.querySelector('mat-dialog-container')).toBeNull());
  });

  it('repite lo elegido y avisa que no se podrá cambiar', async () => {
    await abrir();
    expect(texto()).toContain('¿Confirmas esta solución?');
    expect(texto()).toContain('No podrás cambiarla después.');
    expect(texto()).toContain('R000500');
    expect(texto()).toContain('3 viajeros');
    expect(texto()).toContain('2 reprogramados y 1 reembolsado');
    expect(texto()).toContain('$180.000 a Débito •••• 4417');
  });

  it('sin reembolsos no habla de dinero y el singular se escribe bien', async () => {
    await abrir({
      ...datos,
      resumen: {
        ...datos.resumen,
        total: 1,
        reprogramados: 0,
        reubicados: 1,
        reintegrados: 0,
        totalReintegrado: '0',
      },
    });
    expect(texto()).toContain('1 viajero');
    expect(texto()).toContain('1 reubicado');
    expect(texto()).not.toContain('Reembolso');
  });

  it('«Volver» cierra sin llamar a la API', async () => {
    const { cerrado } = await abrir();
    boton('Volver').click();
    await vi.waitFor(() => expect(cerrado).toHaveBeenCalledWith(undefined));
    expect(confirmarSolucion).not.toHaveBeenCalled();
  });

  it('«Confirmar» envía las soluciones, muestra «Confirmando…» y cierra con el resultado', async () => {
    let resolver!: (v: unknown) => void;
    confirmarSolucion.mockReturnValue(new Promise((r) => (resolver = r)));
    const { ref, cerrado } = await abrir();
    boton('Confirmar').click();
    await vi.waitFor(() => expect(boton('Confirmando…')).toBeTruthy());
    expect(confirmarSolucion).toHaveBeenCalledWith(datos.idReserva, datos.soluciones);
    expect(boton('Confirmando…').disabled).toBe(true);
    // Mientras procesa nada cierra: ni «Volver» ni el velo ni Escape.
    boton('Volver').click();
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click();
    expect(ref.disableClose).toBe(true);
    expect(cerrado).not.toHaveBeenCalled();
    expect(document.querySelector('mat-dialog-container')).not.toBeNull();
    const resultado = { codigoReserva: 'R000500' };
    resolver(resultado);
    await vi.waitFor(() => expect(cerrado).toHaveBeenCalledWith({ tipo: 'confirmada', resultado }));
  });

  it.each([
    [409, 'CUPO_INSUFICIENTE', 'El vuelo 1021 tiene 0 cupos libres en económica y elegiste 2.'],
    [409, 'PLAZO_VENCIDO', 'Se venció el plazo para elegir.'],
    [400, 'VALIDACION', 'Revisa los datos.'],
  ])(
    'un %i %s cierra con el rechazo para que la página lo marque',
    async (estado, codigo, mensaje) => {
      const errores = [{ campo: 'soluciones[0]', mensaje: 'Detalle.' }];
      confirmarSolucion.mockRejectedValue(
        new HttpErrorResponse({
          status: estado,
          error: { estadoHttp: estado, codigo, mensaje, errores },
        }),
      );
      const { cerrado } = await abrir();
      boton('Confirmar').click();
      await vi.waitFor(() =>
        expect(cerrado).toHaveBeenCalledWith({
          tipo: 'rechazada',
          rechazo: { estado, codigo, mensaje, errores },
        }),
      );
    },
  );

  it('un error de red se muestra dentro, no cierra y deja reintentar', async () => {
    confirmarSolucion.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const { cerrado } = await abrir();
    boton('Confirmar').click();
    await vi.waitFor(() => expect(texto()).toContain('No hay conexión con el servidor.'));
    expect(cerrado).not.toHaveBeenCalled();
    expect(boton('Confirmar').disabled).toBe(false);
    confirmarSolucion.mockResolvedValueOnce({ codigoReserva: 'R000500' });
    boton('Confirmar').click();
    await vi.waitFor(() => expect(cerrado).toHaveBeenCalled());
    expect(confirmarSolucion).toHaveBeenCalledTimes(2);
  });
});
