import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { vi } from 'vitest';
import { Reserva } from '../../../core/modelos/reserva';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { reserva } from '../../../core/reservas/reservas-prueba';
import {
  avisoDeCompraCancelada,
  DatosCancelarCompra,
  DialogoCancelarCompra,
  ResultadoCancelarCompra,
} from './dialogo-cancelar-compra';

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

const MOTIVO =
  'Solo se puede cancelar hasta 1 hora antes de la salida. El vuelo sale hoy a las 10:15, en menos de 1 hora.';

const cancelable = (): Reserva =>
  reserva({
    etiqueta: 'PAGADA',
    esCompra: true,
    puedeCancelar: false,
    puedePagar: false,
    cancelacionCompra: {
      cancelable: true,
      motivoNoCancelable: null,
      reintegroPrevisto: { monto: '306000', tarjeta: { tipo: 'DEBITO', ultimos4: '4417' } },
      conCheckin: false,
    },
  });

const noCancelable = (): Reserva =>
  reserva({
    etiqueta: 'PAGADA',
    esCompra: true,
    cancelacionCompra: {
      cancelable: false,
      motivoNoCancelable: MOTIVO,
      reintegroPrevisto: null,
      conCheckin: false,
    },
  });

describe('DialogoCancelarCompra (HU18-V1)', () => {
  const cancelarCompra = vi.fn();
  const detalle = vi.fn();
  let dialogo: MatDialog;

  const contenedor = () => document.querySelector('.cdk-overlay-container')!;
  const texto = () => (contenedor().textContent ?? '').replace(/\s+/g, ' ');
  const boton = (t: string) =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '.cdk-overlay-container mat-dialog-actions button',
      ),
    ).find((b) => b.textContent?.includes(t));

  async function abrir(datos: DatosCancelarCompra, esperar = 'Cancelar compra') {
    const ref = dialogo.open<DialogoCancelarCompra, DatosCancelarCompra, ResultadoCancelarCompra>(
      DialogoCancelarCompra,
      { data: datos },
    );
    const cerrado = vi.fn();
    ref.afterClosed().subscribe(cerrado);
    await vi.waitFor(() => expect(boton(esperar)).toBeTruthy());
    return cerrado;
  }

  beforeEach(() => {
    cancelarCompra.mockReset();
    detalle.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: ReservasApiService, useValue: { cancelarCompra, detalle } }],
    });
    dialogo = TestBed.inject(MatDialog);
  });
  afterEach(async () => {
    dialogo.closeAll();
    await vi.waitFor(() => expect(document.querySelector('mat-dialog-container')).toBeNull());
  });

  it('abierto con la compra no la vuelve a pedir y muestra los datos, el monto y la tarjeta', async () => {
    await abrir(cancelable());
    expect(detalle).not.toHaveBeenCalled();
    const t = texto();
    expect(t).toContain('¿Cancelar esta compra?');
    expect(t).toContain('R000123');
    expect(t).toContain('1055 · Medellín → Bogotá');
    expect(t).toContain('26/11/2026 · 06:40');
    expect(t).toContain('Pasajeros2');
    expect(t).toContain('Monto que se reintegra$306.000 (100 %)');
    expect(t).toContain('Tarjeta que lo recibeDébito •••• 4417');
    expect(t).toContain(
      'No se puede deshacer. El reintegro llega a esa tarjeta aunque esté vencida.',
    );
  });

  it('HU23-V15: con check-in hecho avisa que el pasabordo quedará anulado, antes de «No se puede deshacer»', async () => {
    const compra = cancelable();
    compra.cancelacionCompra!.conCheckin = true;
    await abrir(compra);
    const avisos = Array.from(contenedor().querySelectorAll('app-aviso .aviso__contenido')).map(
      (a) => (a.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
    expect(avisos[0]).toBe('Ya hiciste check-in; tu pasabordo quedará anulado');
    expect(avisos[1]).toContain('No se puede deshacer.');
  });

  it('HU23-V15: sin check-in hecho no menciona el pasabordo', async () => {
    await abrir(cancelable());
    expect(texto()).not.toContain('pasabordo');
  });

  it('con solo el id pide el detalle, muestra la carga y luego los datos', async () => {
    let resolver!: (r: Reserva) => void;
    detalle.mockReturnValue(new Promise<Reserva>((r) => (resolver = r)));
    const cerrado = vi.fn();
    dialogo
      .open(DialogoCancelarCompra, { data: { id: ID } })
      .afterClosed()
      .subscribe(cerrado);
    await vi.waitFor(() => expect(contenedor().querySelector('mat-progress-bar')).not.toBeNull());
    expect(detalle).toHaveBeenCalledWith(ID);
    expect(boton('Cancelar compra')).toBeUndefined();
    resolver(cancelable());
    await vi.waitFor(() => expect(boton('Cancelar compra')).toBeTruthy());
    expect(texto()).toContain('$306.000');
  });

  it('un error al cargar se ve dentro, con «Reintentar»', async () => {
    detalle.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    detalle.mockResolvedValue(cancelable());
    await abrir({ id: ID }, 'Reintentar');
    expect(texto()).toContain('No hay conexión con el servidor.');
    boton('Reintentar')!.click();
    await vi.waitFor(() => expect(boton('Cancelar compra')).toBeTruthy());
  });

  it('«Volver» cierra sin resultado y sin llamar a la API', async () => {
    const cerrado = await abrir(cancelable());
    await vi.waitFor(() => {
      boton('Volver')?.click();
      expect(cerrado).toHaveBeenCalled();
    });
    expect(cerrado.mock.calls[0][0]).toBeFalsy();
    expect(cancelarCompra).not.toHaveBeenCalled();
  });

  it('al confirmar cierra con la respuesta (`cancelada`)', async () => {
    const respuesta = {
      compra: reserva({ etiqueta: 'CANCELADA' }),
      reintegro: { monto: '306000', tarjeta: { tipo: 'DEBITO' as const, ultimos4: '4417' } },
    };
    cancelarCompra.mockResolvedValue(respuesta);
    const cerrado = await abrir(cancelable());
    boton('Cancelar compra')!.click();
    await vi.waitFor(() => expect(cerrado).toHaveBeenCalledWith({ tipo: 'cancelada', respuesta }));
    expect(cancelarCompra).toHaveBeenCalledWith(ID);
  });

  it('mientras procesa el botón queda deshabilitado y no envía dos veces', async () => {
    let resolver!: (r: unknown) => void;
    cancelarCompra.mockReturnValue(new Promise((r) => (resolver = r)));
    await abrir(cancelable());
    const b = boton('Cancelar compra')!;
    b.click();
    b.click();
    await vi.waitFor(() => expect(boton('Cancelando')!.disabled).toBe(true));
    expect(cancelarCompra).toHaveBeenCalledTimes(1);
    resolver({
      compra: reserva(),
      reintegro: { monto: '1', tarjeta: { tipo: 'DEBITO', ultimos4: '1' } },
    });
  });

  it('mientras procesa muestra el spinner y ni «Volver», ni Esc, ni el velo cierran', async () => {
    let resolver!: (r: unknown) => void;
    cancelarCompra.mockReturnValue(new Promise((r) => (resolver = r)));
    const cerrado = await abrir(cancelable());
    boton('Cancelar compra')!.click();
    await vi.waitFor(() => expect(boton('Cancelando')).toBeTruthy());
    expect(boton('Cancelando')!.querySelector('mat-spinner')).not.toBeNull();
    // Sigue enfocable (sin aviso de cdkFocusInitial) pero inactivo.
    expect(boton('Volver')!.disabled).toBe(false);
    expect(boton('Volver')!.getAttribute('aria-disabled')).toBe('true');
    boton('Volver')!.click();
    contenedor()
      .querySelector('mat-dialog-container')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      );
    (document.querySelector('.cdk-overlay-backdrop') as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 50));
    expect(cerrado).not.toHaveBeenCalled();
    resolver({
      compra: reserva(),
      reintegro: { monto: '1', tarjeta: { tipo: 'DEBITO', ultimos4: '1' } },
    });
    await vi.waitFor(() => expect(cerrado).toHaveBeenCalled());
  });

  it('Esc no cierra la confirmación, pero el velo sí cuando no está procesando', async () => {
    const cerrado = await abrir(cancelable());
    contenedor()
      .querySelector('mat-dialog-container')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      );
    await new Promise((r) => setTimeout(r, 50));
    expect(cerrado).not.toHaveBeenCalled();
    (document.querySelector('.cdk-overlay-backdrop') as HTMLElement).click();
    await vi.waitFor(() => expect(cerrado).toHaveBeenCalled());
    expect(cancelarCompra).not.toHaveBeenCalled();
  });

  it('COMPRA_NO_CANCELABLE cierra con `no-cancelable` y el mensaje del servidor', async () => {
    const mensaje = `No puedes cancelar esta compra. ${MOTIVO}`;
    cancelarCompra.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { codigo: 'COMPRA_NO_CANCELABLE', mensaje } }),
    );
    const cerrado = await abrir(cancelable());
    boton('Cancelar compra')!.click();
    await vi.waitFor(() =>
      expect(cerrado).toHaveBeenCalledWith({ tipo: 'no-cancelable', mensaje }),
    );
  });

  it('un error de red se ve dentro, el diálogo sigue abierto y se puede reintentar', async () => {
    cancelarCompra.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    const cerrado = await abrir(cancelable());
    boton('Cancelar compra')!.click();
    await vi.waitFor(() => expect(texto()).toContain('No hay conexión con el servidor.'));
    expect(cerrado).not.toHaveBeenCalled();
    expect(boton('Cancelar compra')!.disabled).toBe(false);
  });

  it('si no es cancelable muestra el motivo con solo «Entendido», que cierra con `no-cancelable`', async () => {
    const cerrado = await abrir(noCancelable(), 'Entendido');
    expect(texto()).toContain(MOTIVO);
    expect(texto().split('No puedes cancelar esta compra').length - 1).toBe(1);
    expect(boton('Cancelar compra')).toBeUndefined();
    expect(boton('Volver')).toBeUndefined();
    boton('Entendido')!.click();
    await vi.waitFor(() =>
      expect(cerrado).toHaveBeenCalledWith({
        tipo: 'no-cancelable',
        mensaje: `No puedes cancelar esta compra. ${MOTIVO}`,
      }),
    );
    expect(cancelarCompra).not.toHaveBeenCalled();
  });

  it('avisoDeCompraCancelada lleva el «$» pegado y la tarjeta', () => {
    const aviso = avisoDeCompraCancelada({
      compra: reserva({ codigo: 'R000200' }),
      reintegro: { monto: '306000', tarjeta: { tipo: 'DEBITO', ultimos4: '4417' } },
    });
    expect(aviso.titulo).toBe('Compra R000200 cancelada.');
    expect(aviso.texto).toBe(
      'Reintegramos $306.000 a Débito •••• 4417 y enviamos la confirmación a tu correo. La compra pasó a tu historial como «Cancelada».',
    );
  });
});
