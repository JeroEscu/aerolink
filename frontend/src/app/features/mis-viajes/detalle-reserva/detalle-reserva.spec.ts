import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { reserva } from '../../../core/reservas/reservas-prueba';
import { Reserva } from '../../../core/modelos/reserva';
import { DetalleReserva, origenValido } from './detalle-reserva';

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

describe('DetalleReserva (HU19-V6, HU16)', () => {
  const detalle = vi.fn();
  const cancelar = vi.fn();
  const cancelarCompra = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ');

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function abrir(respuesta: Reserva | Error): Promise<void> {
    detalle.mockReset();
    if (respuesta instanceof HttpErrorResponse) {
      detalle.mockRejectedValue(respuesta);
    } else {
      detalle.mockResolvedValue(respuesta);
    }
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/mis-viajes/${ID}`, DetalleReserva);
    await asentar();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'mis-viajes/:id', component: DetalleReserva },
          { path: 'mis-viajes', component: DetalleReserva },
        ]),
        { provide: ReservasApiService, useValue: { detalle, cancelar, cancelarCompra } },
      ],
    });
  });

  it('R5.6: una reserva vigente muestra código, etiqueta, vuelo, viajeros, precio congelado, total y plazo', async () => {
    await abrir(reserva());
    expect(detalle).toHaveBeenCalledWith(ID);
    const titulo = el().querySelector('h1')!;
    expect(texto(titulo)).toContain('Reserva R000123');
    expect(texto(titulo)).toContain('Reservada');
    const vuelo = texto(el().querySelector('.vuelo')!);
    expect(vuelo).toContain('Vuelo 1055');
    expect(vuelo).toContain('Económica');
    expect(vuelo).toContain('Medellín → Bogotá');
    expect(vuelo).toContain('Salida · 26/11/2026');
    expect(vuelo).toContain('06:40 · Medellín, UTC-5');
    expect(vuelo).toContain('Llegada · 26/11/2026');
    expect(vuelo).toContain('07:45 · Bogotá, UTC-5');
    expect(vuelo).toContain('1 h 05 min');
    const viajeros = Array.from(el().querySelectorAll('.viajero')).map((v) => texto(v));
    expect(viajeros[0]).toContain('Camila Restrepo Gil');
    expect(viajeros[0]).toContain('Cédula de ciudadanía · 1088254763');
    expect(viajeros[1]).toContain('Julián David Restrepo Gil');
    expect(viajeros[1]).toContain('Pasaporte · PE084512');
    const panel = texto(el().querySelector('.panel')!);
    expect(panel).toContain('Código de reserva');
    expect(panel).toContain('Precio por tiquete');
    expect(panel).toContain('$153.000');
    const filas = Array.from(el().querySelectorAll('.panel__fila')).map((f) => [
      texto(f.querySelector('dt')!),
      texto(f.querySelector('dd')!).trim(),
    ]);
    expect(filas[1]).toEqual(['Pasajeros', '2']);
    expect(panel).toContain('Total de la reserva');
    expect(panel).toContain('$306.000');
    expect(panel).toContain('Paga antes del 17/11/2026 a las 09:41');
    expect(panel).toContain('El precio quedó congelado cuando reservaste.');
  });

  it('C7.1: una reserva vigente tiene «Pagar» (a /pago?reservas=) y «Cancelar reserva»', async () => {
    await abrir(reserva());
    const pagar = el().querySelector<HTMLAnchorElement>('.panel a.panel__pagar')!;
    expect(texto(pagar)).toContain('Pagar');
    expect(pagar.getAttribute('href')).toBe('/pago?reservas=3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b');
    const botones = Array.from(el().querySelectorAll('.panel button')).map((b) => texto(b).trim());
    expect(botones).toEqual(['close Cancelar reserva']);
  });

  it('sin puedePagar no hay «Pagar»', async () => {
    await abrir(reserva({ puedePagar: false, etiqueta: 'VENCIDA', puedeCancelar: false }));
    expect(el().querySelector('.panel__pagar')).toBeNull();
  });

  describe('C7.4: detalle de una compra (HU19-V5)', () => {
    const compra = () =>
      reserva({
        etiqueta: 'PAGADA',
        puedeCancelar: false,
        puedePagar: false,
        fechaVencimiento: null,
        fechaPago: '2026-11-14T23:20:00.000Z',
        costoTiquete: '170000',
        precioTiquete: '153000',
        porcentajeDescuento: 10,
        total: '306000',
        movimientos: [
          {
            tipo: 'PAGO',
            monto: '306000',
            // 18:20 en Colombia
            fecha: '2026-11-14T23:20:00.000Z',
            tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
          },
        ],
      });

    it('título «Compra …» con «Pagada», precio con el original tachado, total pagado y movimientos', async () => {
      await abrir(compra());
      const titulo = el().querySelector('h1')!;
      expect(texto(titulo)).toContain('Compra R000123');
      expect(texto(titulo)).toContain('Pagada');
      const panel = texto(el().querySelector('.panel')!);
      expect(panel).toContain('Código de reserva');
      expect(texto(el().querySelector('.panel__original')!)).toContain('$170.000');
      expect(el().querySelector('.panel__original')!.tagName).toBe('S');
      expect(panel).toContain('$153.000');
      expect(panel).toContain('(−10 %)');
      expect(panel).toContain('Total pagado');
      expect(panel).toContain('$306.000');
      expect(panel).toContain('Movimientos de la tarjeta');
      const mov = texto(el().querySelector('.movimiento')!);
      expect(mov).toContain('Pago');
      expect(mov).toContain('− $306.000');
      expect(mov).toContain('Débito •••• 4417 · 14/11/2026 · 18:20');
    });

    it('sin «Cancelar compra», sin «Pagar» y sin plazo', async () => {
      await abrir(compra());
      expect(texto()).not.toContain('Cancelar');
      expect(el().querySelector('.panel__pagar')).toBeNull();
      expect(texto()).not.toContain('Paga antes');
    });

    it('un reintegro suma y lleva su insignia', async () => {
      const c = compra();
      c.movimientos.push({
        tipo: 'REINTEGRO',
        monto: '306000',
        fecha: '2026-11-15T15:00:00.000Z',
        tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
      });
      await abrir(c);
      const filas = Array.from(el().querySelectorAll('.movimiento')).map((m) => texto(m));
      expect(filas[1]).toContain('Reintegro');
      expect(filas[1]).toContain('+ $306.000');
    });

    it('sin descuento no hay precio tachado', async () => {
      await abrir({ ...compra(), porcentajeDescuento: 0, precioTiquete: '170000' });
      expect(el().querySelector('.panel__original')).toBeNull();
    });

    it('la miga lleva a la pestaña Compras', async () => {
      await abrir(compra());
      expect(el().querySelector('a.detalle__volver')?.getAttribute('href')).toBe(
        '/mis-viajes?pestana=compras',
      );
      expect(texto(el().querySelector('a.detalle__volver')!)).toContain('Mis viajes');
    });
  });

  describe('cancelar compra (HU18-V1, HU18-V3)', () => {
    const cancelable = () =>
      reserva({
        etiqueta: 'PAGADA',
        esCompra: true,
        puedeCancelar: false,
        puedePagar: false,
        fechaVencimiento: null,
        cancelacionCompra: {
          cancelable: true,
          motivoNoCancelable: null,
          reintegroPrevisto: { monto: '306000', tarjeta: { tipo: 'DEBITO', ultimos4: '4417' } },
        },
      });
    const MOTIVO =
      'Solo se puede cancelar hasta 1 hora antes de la salida y este vuelo sale hoy a las 10:15, en menos de 1 hora.';
    const noCancelable = () =>
      reserva({
        etiqueta: 'PAGADA',
        esCompra: true,
        puedeCancelar: false,
        puedePagar: false,
        fechaVencimiento: null,
        cancelacionCompra: {
          cancelable: false,
          motivoNoCancelable: MOTIVO,
          reintegroPrevisto: null,
        },
      });
    const enDialogo = () => document.querySelector('.cdk-overlay-container')!;
    const botonDialogo = (t: string) =>
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '.cdk-overlay-container mat-dialog-actions button',
        ),
      ).find((b) => b.textContent?.includes(t));
    const hasta = async (condicion: () => boolean) => {
      for (let i = 0; i < 100 && !condicion(); i++) {
        await new Promise((r) => setTimeout(r, 20));
        harness.detectChanges();
      }
    };
    const botonPanel = () =>
      Array.from(el().querySelectorAll<HTMLButtonElement>('.panel button')).find((b) =>
        b.textContent?.includes('Cancelar compra'),
      );

    beforeEach(() => {
      cancelarCompra.mockReset();
    });
    afterEach(() => TestBed.inject(MatDialog).closeAll());

    it('cancelable: muestra «Cancelar compra» y ningún aviso', async () => {
      await abrir(cancelable());
      expect(botonPanel()).toBeTruthy();
      expect(texto()).not.toContain('No puedes cancelar esta compra.');
    });

    it('no cancelable: aviso de HU18-V3 con el motivo, sin la acción y sin «Si el vuelo ya salió…»', async () => {
      await abrir(noCancelable());
      expect(botonPanel()).toBeUndefined();
      const aviso = texto(el().querySelector('.aviso--aviso')!);
      expect(aviso).toContain('No puedes cancelar esta compra.');
      expect(aviso).toContain(MOTIVO);
      expect(texto()).not.toContain('tampoco se puede cancelar');
    });

    it('una compra sin vista previa (null) no ofrece nada', async () => {
      await abrir(reserva({ etiqueta: 'PAGADA', esCompra: true, cancelacionCompra: null }));
      expect(botonPanel()).toBeUndefined();
      expect(el().querySelector('.aviso--aviso')).toBeNull();
    });

    it('el diálogo usa la compra ya cargada (sin pedirla otra vez) y «Volver» no cancela', async () => {
      await abrir(cancelable());
      botonPanel()!.click();
      await hasta(() => botonDialogo('Volver') !== undefined);
      expect(texto(enDialogo())).toContain('Monto que se reintegra$306.000 (100 %)');
      expect(detalle).toHaveBeenCalledTimes(1);
      botonDialogo('Volver')!.click();
      await hasta(() => document.querySelector('mat-dialog-container') === null);
      expect(cancelarCompra).not.toHaveBeenCalled();
    });

    it('al cancelar vuelve a ?pestana=compras con el aviso en el estado', async () => {
      await abrir(cancelable());
      cancelarCompra.mockResolvedValue({
        compra: reserva({ codigo: 'R000123', etiqueta: 'CANCELADA' }),
        reintegro: { monto: '306000', tarjeta: { tipo: 'DEBITO', ultimos4: '4417' } },
      });
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
      botonPanel()!.click();
      await hasta(() => botonDialogo('Cancelar compra') !== undefined);
      botonDialogo('Cancelar compra')!.click();
      await hasta(() => navegar.mock.calls.length > 0);
      expect(cancelarCompra).toHaveBeenCalledWith(ID);
      expect(navegar).toHaveBeenCalledWith('/mis-viajes?pestana=compras', {
        state: {
          aviso: {
            titulo: 'Compra R000123 cancelada.',
            texto:
              'Reintegramos $306.000 a Débito •••• 4417 y enviamos la confirmación a tu correo. La compra pasó a tu historial como «Cancelada».',
          },
        },
      });
    });

    it('si el plazo se cerró (409) recarga el detalle y aparece el aviso de HU18-V3', async () => {
      await abrir(cancelable());
      cancelarCompra.mockRejectedValue(
        new HttpErrorResponse({
          status: 409,
          error: { codigo: 'COMPRA_NO_CANCELABLE', mensaje: 'No puedes cancelar esta compra.' },
        }),
      );
      detalle.mockResolvedValue(noCancelable());
      botonPanel()!.click();
      await hasta(() => botonDialogo('Cancelar compra') !== undefined);
      botonDialogo('Cancelar compra')!.click();
      await hasta(() => el().querySelector('.aviso--aviso') !== null);
      expect(detalle).toHaveBeenCalledTimes(2);
      expect(botonPanel()).toBeUndefined();
    });
  });

  describe('cancelar (R6.1, R6.3, R6.4)', () => {
    const enDialogo = () => document.querySelector('.cdk-overlay-container')!;
    const botonDialogo = (t: string) =>
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '.cdk-overlay-container mat-dialog-actions button',
        ),
      ).find((b) => b.textContent?.includes(t))!;
    const esperar = () => new Promise((r) => setTimeout(r, 40));
    /** Espera a que se cumpla algo (los diálogos cierran tras su animación de salida). */
    const hasta = async (condicion: () => boolean) => {
      for (let i = 0; i < 100 && !condicion(); i++) {
        await new Promise((r) => setTimeout(r, 20));
        harness.detectChanges();
      }
    };
    const textoDialogos = () => document.querySelector('.cdk-overlay-container')?.textContent ?? '';
    const abrirDialogo = async () => {
      Array.from(el().querySelectorAll<HTMLButtonElement>('.panel button'))
        .find((b) => b.textContent?.includes('Cancelar reserva'))!
        .click();
      await esperar();
      await asentar();
    };

    beforeEach(() => cancelar.mockReset());
    afterEach(() => TestBed.inject(MatDialog).closeAll());

    it('el diálogo muestra la reserva y «Volver» no llama a la API', async () => {
      await abrir(reserva());
      await abrirDialogo();
      await hasta(() => enDialogo().contains(document.activeElement));
      expect(texto(enDialogo())).toContain('¿Cancelar esta reserva?');
      expect(texto(enDialogo())).toContain('R000123');
      expect(enDialogo().contains(document.activeElement)).toBe(true);
      botonDialogo('Volver').click();
      await esperar();
      expect(cancelar).not.toHaveBeenCalled();
      expect(TestBed.inject(Router).url).toBe(`/mis-viajes/${ID}`);
    });

    it('al confirmar vuelve a Mis viajes con el aviso en el estado', async () => {
      await abrir(reserva());
      cancelar.mockResolvedValue(reserva({ etiqueta: 'CANCELADA', puedeCancelar: false }));
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
      await abrirDialogo();
      botonDialogo('Cancelar reserva').click();
      await hasta(() => navegar.mock.calls.length > 0);
      expect(cancelar).toHaveBeenCalledWith(ID);
      expect(navegar).toHaveBeenCalledWith('/mis-viajes', {
        state: {
          aviso: {
            titulo: 'Reserva R000123 cancelada.',
            texto: 'Liberamos los cupos.',
          },
        },
      });
    });

    it('RESERVA_VENCIDA abre «La reserva ya venció» (solo «Entendido») y recarga el detalle', async () => {
      await abrir(reserva());
      const mensaje =
        'La reserva R000123 ya venció. Superó su plazo de pago (17/11/2026 a las 09:41). Ya no se puede cancelar.';
      const abrirDialogoReal = TestBed.inject(MatDialog).open.bind(TestBed.inject(MatDialog));
      let llamadasADialogo = 0;
      // El diálogo de confirmación se simula (su error de la API se prueba en su propio spec y en
      // mis-viajes); el de «ya venció» se abre de verdad.
      const abrirSimulado = vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(((
        componente: never,
        config: never,
      ) => {
        llamadasADialogo++;
        return llamadasADialogo === 1
          ? { afterClosed: () => of({ tipo: 'vencida', mensaje }) }
          : abrirDialogoReal(componente, config);
      }) as never);
      Array.from(el().querySelectorAll<HTMLButtonElement>('.panel button'))
        .find((b) => b.textContent?.includes('Cancelar reserva'))!
        .click();
      await hasta(() => textoDialogos().includes('La reserva ya venció'));
      expect(abrirSimulado).toHaveBeenCalledTimes(2);
      expect(texto(enDialogo())).toContain(mensaje);
      expect(texto(enDialogo())).not.toContain('historial');
      const botones = Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '.cdk-overlay-container mat-dialog-actions button',
        ),
      );
      expect(botones.map((b) => texto(b).trim())).toEqual(['Entendido']);
      const llamadas = detalle.mock.calls.length;
      detalle.mockResolvedValue(reserva({ etiqueta: 'VENCIDA', puedeCancelar: false }));
      botones[0].click();
      await hasta(() => detalle.mock.calls.length === llamadas + 1);
      await asentar();
      expect(detalle.mock.calls.length).toBe(llamadas + 1);
      expect(texto(el().querySelector('h1')!)).toContain('Vencida');
    });
  });

  it('lleva la miga «Mis viajes» al listado', async () => {
    await abrir(reserva());
    const volver = el().querySelector<HTMLAnchorElement>('a.detalle__volver')!;
    expect(texto(volver)).toContain('Mis viajes');
    expect(volver.getAttribute('href')).toBe('/mis-viajes');
  });

  it('VENCIDA: etiqueta «Vencida» y sin acciones', async () => {
    await abrir(reserva({ etiqueta: 'VENCIDA', puedeCancelar: false }));
    expect(texto(el().querySelector('h1')!)).toContain('Vencida');
    expect(texto(el().querySelector('.panel__estado')!)).toContain(
      'La reserva venció el 17/11/2026 a las 09:41. Ya no se puede pagar ni cancelar.',
    );
    expect(el().querySelectorAll('.panel button').length).toBe(0);
    expect(texto()).not.toContain('El precio quedó congelado');
  });

  it('CANCELADA: etiqueta «Cancelada» con su fecha y sin acciones', async () => {
    await abrir(
      reserva({
        etiqueta: 'CANCELADA',
        puedeCancelar: false,
        fechaCancelacion: '2026-11-16T20:00:00.000Z',
      }),
    );
    expect(texto(el().querySelector('h1')!)).toContain('Cancelada');
    expect(texto(el().querySelector('.panel__estado')!)).toContain(
      'Reserva cancelada el 16/11/2026 a las 15:00.',
    );
    expect(el().querySelectorAll('.panel button').length).toBe(0);
  });

  it('un precio sin descuento no muestra el porcentaje', async () => {
    await abrir(reserva({ porcentajeDescuento: 0 }));
    expect(texto(el().querySelector('.panel')!)).not.toContain('%');
  });

  it('R5.7: un 404 dice «No encontramos esa reserva.» con «‹ Volver» a Mis viajes', async () => {
    await abrir(
      new HttpErrorResponse({
        status: 404,
        error: { codigo: 'NO_ENCONTRADO', mensaje: 'No encontramos esa reserva.' },
      }),
    );
    expect(texto(el().querySelector('h1')!).trim()).toBe('Reserva no encontrada');
    expect(texto()).toContain('No encontramos esa reserva.');
    const enlace = Array.from(
      el().querySelectorAll<HTMLAnchorElement>('a.mat-mdc-unelevated-button'),
    ).find((a) => a.textContent?.includes('Volver'));
    expect(enlace?.getAttribute('href')).toBe('/mis-viajes');
    expect(el().querySelector('.panel')).toBeNull();
  });

  it('C7.5: el 404 de «detalle no disponible» muestra el mensaje del servidor y «Volver»', async () => {
    const mensaje =
      'El detalle de este viaje todavía no está disponible porque el vuelo ya se realizó o fue cancelado. Pronto podrás verlo en el historial de Mis viajes.';
    await abrir(
      new HttpErrorResponse({ status: 404, error: { codigo: 'NO_ENCONTRADO', mensaje } }),
    );
    expect(texto(el().querySelector('h1')!).trim()).toBe('Detalle no disponible');
    expect(texto(el().querySelector('.vacio')!)).toContain(mensaje);
    expect(texto()).not.toContain('Puede que el enlace esté incompleto');
    const enlace = Array.from(el().querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Volver'),
    );
    expect(enlace).toBeTruthy();
  });

  it('origenValido: solo la billetera o «Mis viajes»', () => {
    expect(origenValido('/billetera')).toBe('/billetera');
    expect(origenValido('/mis-viajes')).toBe('/mis-viajes');
    expect(origenValido('/mis-viajes?pestana=compras')).toBe('/mis-viajes?pestana=compras');
    for (const malo of [
      null,
      undefined,
      42,
      '/pago',
      '//evil.com',
      'https://evil.com',
      '/mis-viajesx',
      '/mis-viajes/../x',
    ]) {
      expect(origenValido(malo)).toBeNull();
    }
  });

  it('un error de red muestra el mensaje y permite reintentar', async () => {
    await abrir(new HttpErrorResponse({ status: 0 }));
    expect(texto()).toContain('No hay conexión con el servidor.');
    detalle.mockResolvedValue(reserva());
    Array.from(el().querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent?.includes('Reintentar'))!
      .click();
    await asentar();
    expect(texto(el().querySelector('h1')!)).toContain('Reserva R000123');
  });
});
