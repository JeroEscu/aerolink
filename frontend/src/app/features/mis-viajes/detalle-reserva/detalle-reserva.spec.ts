import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { reserva } from '../../../core/reservas/reservas-prueba';
import { Reserva } from '../../../core/modelos/reserva';
import { DetalleReserva, origenValido } from './detalle-reserva';

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

describe('DetalleReserva (HU19-V5 a V7B, HU16, HU18)', () => {
  const detalle = vi.fn();
  const cancelar = vi.fn();
  const cancelarCompra = vi.fn();
  const descargarPasabordoComprador = vi.fn();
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
        { provide: CheckInApiService, useValue: { descargarPasabordoComprador } },
      ],
    });
  });

  describe('check-in por viajero (HU23-V14)', () => {
    const conCheckin = () => {
      const r = reserva({ etiqueta: 'PAGADA', esCompra: true, fechaVencimiento: null });
      r.viajeros[0].checkin = 'CONFIRMADO';
      r.viajeros[0].silla = '14C';
      r.viajeros[1].checkin = 'PENDIENTE';
      return r;
    };

    it('muestra silla, «Check-in hecho» y «Descargar pasabordo» o «Check-in pendiente» sin descarga', async () => {
      await abrir(conCheckin());
      const [camila, julian] = Array.from(el().querySelectorAll('.viajero')).map((v) => texto(v));
      expect(camila).toContain('Check-in hecho');
      expect(camila).toContain('14C');
      expect(camila).toContain('Descargar pasabordo');
      // Aquí sí se muestran tipo y número de documento, como en el detalle del sprint 3.
      expect(camila).toContain('Cédula de ciudadanía · 1088254763');
      expect(julian).toContain('Check-in pendiente');
      expect(julian).not.toContain('Descargar pasabordo');
    });

    it('«Descargar pasabordo» pide el PDF con la compra y el tiquete del viajero', async () => {
      descargarPasabordoComprador.mockReset();
      descargarPasabordoComprador.mockResolvedValue(new Blob(['%PDF']));
      URL.createObjectURL = vi.fn(() => 'blob:x');
      URL.revokeObjectURL = vi.fn();
      const clic = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      await abrir(conCheckin());
      const boton = el().querySelector<HTMLButtonElement>('app-boton-pasabordo button')!;
      expect(boton.getAttribute('aria-label')).toBe('Descargar pasabordo de Camila Restrepo Gil');
      boton.click();
      await vi.waitFor(() => expect(clic).toHaveBeenCalled());
      expect(descargarPasabordoComprador).toHaveBeenCalledWith(
        '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b',
        't1',
      );
      expect((clic.mock.contexts[0] as HTMLAnchorElement).download).toBe(
        'pasabordo-R000123-14C.pdf',
      );
      vi.restoreAllMocks();
    });

    it('si la compra no está vigente (checkin nulo) no muestra nada del check-in', async () => {
      await abrir(reserva());
      expect(texto()).not.toContain('Check-in');
      expect(el().querySelector('app-estado-checkin-viajero')).toBeNull();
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

  it('F3.3: tras elegir la solución muestra el aviso que trae la navegación', async () => {
    detalle.mockReset();
    detalle.mockResolvedValue(reserva({ etiqueta: 'PAGADA', esCompra: true }));
    harness = await RouterTestingHarness.create();
    await TestBed.inject(Router).navigateByUrl(`/mis-viajes/${ID}`, {
      state: {
        avisoDetalle: {
          tipo: 'exito',
          texto: 'Guardamos la solución de R000500 y te enviamos la confirmación por correo.',
        },
      },
    });
    await asentar();
    const aviso = el().querySelector('.detalle__contenido > app-aviso')!;
    expect(texto(aviso)).toContain(
      'Guardamos la solución de R000500 y te enviamos la confirmación por correo.',
    );
    expect(aviso.classList.contains('aviso--exito')).toBe(true);
  });

  it('un aviso de otro tipo o mal formado en el estado se ignora', async () => {
    detalle.mockReset();
    detalle.mockResolvedValue(reserva());
    harness = await RouterTestingHarness.create();
    await TestBed.inject(Router).navigateByUrl(`/mis-viajes/${ID}`, {
      state: { avisoDetalle: { tipo: 'peligro', texto: 'x' } },
    });
    await asentar();
    expect(el().querySelector('.detalle__contenido > app-aviso')).toBeNull();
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
        esCompra: true,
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
          conCheckin: false,
        },
      });
    const MOTIVO =
      'Solo se puede cancelar hasta 1 hora antes de la salida. El vuelo sale hoy a las 10:15, en menos de 1 hora.';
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
          conCheckin: false,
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
      expect(aviso).toContain('No puedes cancelar esta compra. Solo se puede cancelar');
      expect(aviso).toContain(MOTIVO);
      expect(aviso.split('No puedes cancelar esta compra.').length - 1).toBe(1);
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
            texto: 'Liberamos los cupos. La reserva pasó a tu historial como «Cancelada».',
          },
        },
      });
    });

    it('H3.2: RESERVA_VENCIDA abre «La reserva ya venció» con solo «Ver historial», que lleva a la pestaña Historial', async () => {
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
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
      Array.from(el().querySelectorAll<HTMLButtonElement>('.panel button'))
        .find((b) => b.textContent?.includes('Cancelar reserva'))!
        .click();
      await hasta(() => textoDialogos().includes('La reserva ya venció'));
      expect(abrirSimulado).toHaveBeenCalledTimes(2);
      expect(texto(enDialogo())).toContain(mensaje);
      const botones = Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '.cdk-overlay-container mat-dialog-actions button',
        ),
      );
      expect(botones.map((b) => texto(b).trim())).toEqual(['Ver historial']);
      botones[0].click();
      await hasta(() => navegar.mock.calls.length > 0);
      expect(navegar).toHaveBeenCalledWith('/mis-viajes?pestana=historial');
    });
  });

  describe('historial: cada etiqueta (HU19-V3 a V7B, H2.4 a H2.7)', () => {
    const TARJETA = { tipo: 'DEBITO' as const, ultimos4: '4417' };
    const pago = {
      tipo: 'PAGO' as const,
      monto: '306000',
      fecha: '2026-11-14T23:20:00.000Z',
      tarjeta: TARJETA,
    };
    const reintegro = {
      tipo: 'REINTEGRO' as const,
      monto: '153000',
      fecha: '2026-11-16T13:30:00.000Z',
      tarjeta: TARJETA,
    };
    const base = (parcial: Partial<Reserva>) =>
      reserva({
        puedeCancelar: false,
        puedePagar: false,
        fechaVencimiento: null,
        esCompra: true,
        fechaPago: '2026-11-14T23:20:00.000Z',
        movimientos: [pago],
        ...parcial,
      });
    const botones = () => Array.from(el().querySelectorAll('.panel button'));

    describe('020: fuerza mayor elegida por el cliente (F6.2 a F6.5)', () => {
      const motivo = { motivo: 'Condiciones meteorológicas adversas' };
      const automatico = (
        tipo: 'EN_PROCESO' | 'VENCIDO' | 'SIN_VENTANA',
        fecha: string | null,
      ): Partial<Reserva> => ({
        etiqueta: 'REEMBOLSADA_AUTOMATICAMENTE',
        cancelacionAerolinea: motivo,
        reembolsoAutomatico: { tipo, monto: '306000', tarjeta: TARJETA, fecha },
        movimientos: fecha === null ? [pago] : [pago, { ...reintegro, monto: '306000' }],
      });
      // El aviso antepone el nombre del icono («info») al texto.
      const nota = () =>
        texto(el().querySelector('.panel app-aviso')!)
          .trim()
          .replace(/^info /, '');

      it('F6.2: ELIGE_SOLUCION muestra el motivo, el plazo y «Elegir solución» hacia la página', async () => {
        await abrir(
          base({
            etiqueta: 'ELIGE_SOLUCION',
            cancelacionAerolinea: motivo,
            // 14:41 UTC = 09:41 en Colombia
            solucion: { plazo: '2026-11-26T14:41:00.000Z', puedeElegir: true },
          }),
        );
        const titulo = texto(el().querySelector('h1')!);
        expect(titulo).toContain('Compra R000123');
        expect(titulo).toContain('Elige tu solución');
        const panel = texto(el().querySelector('.panel')!);
        expect(panel).toContain('Elige la solución antes del 26/11/2026 a las 09:41');
        expect(panel).toContain('Motivo');
        expect(panel).toContain('Condiciones meteorológicas adversas');
        expect(panel).not.toContain('Cancelar compra');
        const enlace = el().querySelector<HTMLAnchorElement>('.panel a[href$="/solucion"]')!;
        expect(enlace.textContent).toContain('Elegir solución');
        expect(enlace.getAttribute('href')).toBe(`/mis-viajes/${ID}/solucion`);
        expect(el().querySelector('a.detalle__volver')?.getAttribute('href')).toBe(
          '/mis-viajes?pestana=compras',
        );
      });

      it('ELIGE_SOLUCION sin puedeElegir no ofrece la acción', async () => {
        await abrir(
          base({
            etiqueta: 'ELIGE_SOLUCION',
            solucion: { plazo: '2026-11-26T14:41:00.000Z', puedeElegir: false },
          }),
        );
        expect(el().querySelector('.panel a[href$="/solucion"]')).toBeNull();
      });

      it('F6.3: EN_PROCESO dice «Estamos procesando el reembolso.»', async () => {
        await abrir(base(automatico('EN_PROCESO', null)));
        expect(texto(el().querySelector('h1')!)).toContain('Reembolsada automáticamente');
        expect(nota()).toBe('Estamos procesando el reembolso.');
        expect(el().querySelector('.panel a[href$="/solucion"]')).toBeNull();
      });

      it('F6.4: VENCIDO con el monto, la tarjeta y la fecha, y los movimientos', async () => {
        await abrir(base(automatico('VENCIDO', '2026-11-25T15:00:00.000Z')));
        expect(nota()).toBe(
          'No elegiste una solución a tiempo. Reembolsamos $306.000 a Débito •••• 4417 el 25/11/2026.',
        );
        expect(texto(el().querySelector('.panel')!)).toContain('Condiciones meteorológicas');
        expect(el().querySelectorAll('.movimiento').length).toBe(2);
        expect(el().querySelector('a.detalle__volver')?.getAttribute('href')).toBe(
          '/mis-viajes?pestana=historial',
        );
      });

      it('F6.4: SIN_VENTANA con el texto exacto de la clarificación 2 (sin punto final)', async () => {
        await abrir(base(automatico('SIN_VENTANA', '2026-11-25T15:00:00.000Z')));
        expect(nota()).toBe(
          'Reembolsamos $306.000 a Débito •••• 4417 el 25/11/2026. Lamentamos los inconvenientes',
        );
      });

      it('con tarjeta de crédito dice «Crédito •••• NNNN»', async () => {
        await abrir(
          base({
            ...automatico('VENCIDO', '2026-11-25T15:00:00.000Z'),
            reembolsoAutomatico: {
              tipo: 'VENCIDO',
              monto: '153000',
              tarjeta: { tipo: 'CREDITO', ultimos4: '0042' },
              fecha: '2026-11-25T15:00:00.000Z',
            },
          }),
        );
        expect(nota()).toContain('Reembolsamos $153.000 a Crédito •••• 0042 el 25/11/2026.');
      });
    });

    it('REALIZADA: «Compra», insignia «Realizada», movimientos y sin acciones', async () => {
      await abrir(base({ etiqueta: 'REALIZADA' }));
      const titulo = texto(el().querySelector('h1')!);
      expect(titulo).toContain('Compra R000123');
      expect(titulo).toContain('Realizada');
      expect(texto(el().querySelector('.panel')!)).toContain('Movimientos de la tarjeta');
      expect(texto(el().querySelector('.panel')!)).toContain('Total pagado');
      expect(botones().length).toBe(0);
      expect(el().querySelector('.aviso')).toBeNull();
      expect(el().querySelector('a.detalle__volver')?.getAttribute('href')).toBe(
        '/mis-viajes?pestana=historial',
      );
    });

    it('compra CANCELADA por el cliente: nota con la fecha, «$» pegado y la tarjeta, y los dos movimientos', async () => {
      await abrir(
        base({
          etiqueta: 'CANCELADA',
          fechaCancelacion: '2026-11-16T13:30:00.000Z',
          cancelacionCliente: {
            fecha: '2026-11-16T13:30:00.000Z',
            monto: '306000',
            tarjeta: TARJETA,
          },
          movimientos: [pago, { ...reintegro, monto: '306000' }],
        }),
      );
      expect(texto(el().querySelector('h1')!)).toContain('Compra R000123');
      expect(texto(el().querySelector('h1')!)).toContain('Cancelada');
      expect(texto(el().querySelector('.panel__estado')!)).toContain(
        'Cancelaste esta compra el 16/11/2026. Reintegramos $306.000 a Débito •••• 4417.',
      );
      const filas = Array.from(el().querySelectorAll('.movimiento')).map((m) => texto(m));
      expect(filas.length).toBe(2);
      expect(filas[1]).toContain('Reintegro');
      expect(filas[1]).toContain('+ $306.000');
      expect(botones().length).toBe(0);
      expect(texto()).not.toContain('Se liberaron los cupos');
    });

    it('CANCELADA_AEROLINEA: motivo, y en Viajeros una línea por viajero con su solución', async () => {
      const r = base({
        etiqueta: 'CANCELADA_AEROLINEA',
        cancelacionAerolinea: { motivo: 'Mantenimiento no programado de la aeronave.' },
        movimientos: [pago, reintegro],
      });
      r.viajeros[0].solucion = {
        tipo: 'REINTEGRAR',
        fecha: '2026-11-16T13:30:00.000Z',
        monto: '153000',
        tarjeta: TARJETA,
        vueloNuevo: null,
        compraNueva: null,
      };
      r.viajeros[1].solucion = {
        tipo: 'REUBICAR',
        fecha: '2026-11-16T13:30:00.000Z',
        monto: null,
        tarjeta: null,
        vueloNuevo: {
          codigo: 1015,
          origen: 'Cali',
          destino: 'Cartagena',
          salida: {
            instante: '2026-11-30T14:00:00.000Z',
            fecha: '30/11/2026',
            hora: '09:00',
            ciudad: 'Cali',
            zona: 'UTC-5',
          },
        },
        compraNueva: { id: 'nueva-1', codigo: 'R000124' },
      };
      await abrir(r);
      expect(texto(el().querySelector('h1')!)).toContain('Cancelada por la aerolínea');
      expect(texto(el().querySelector('.panel__motivo')!)).toContain('Motivo');
      expect(texto(el().querySelector('.panel__motivo')!)).toContain(
        'Mantenimiento no programado de la aeronave.',
      );
      const lineas = Array.from(el().querySelectorAll('.viajero__solucion')).map((l) => texto(l));
      expect(lineas.length).toBe(2);
      expect(lineas[0]).toContain('Reintegramos $153.000 a Débito •••• 4417 el 16/11/2026.');
      expect(lineas[1]).toContain(
        'Reubicado en el vuelo 1015 Cali → Cartagena (30/11/2026, 09:00) · Compra R000124',
      );
      const enlaces = el().querySelectorAll<HTMLAnchorElement>('.viajero__enlace');
      expect(enlaces.length).toBe(1);
      expect(enlaces[0].textContent?.trim()).toBe('Ver la nueva compra');
      expect(enlaces[0].getAttribute('aria-label')).toBe('Ver la nueva compra R000124');
      expect(enlaces[0].getAttribute('href')).toBe('/mis-viajes/nueva-1');
      expect(el().querySelectorAll('.movimiento').length).toBe(2);
      expect(botones().length).toBe(0);
    });

    it('REPROGRAMAR: «Reprogramado para el … a las …» con «Ver la compra»', async () => {
      const r = base({ etiqueta: 'CANCELADA_AEROLINEA', cancelacionAerolinea: { motivo: null } });
      r.viajeros[0].solucion = {
        tipo: 'REPROGRAMAR',
        fecha: '2026-11-16T13:30:00.000Z',
        monto: null,
        tarjeta: null,
        vueloNuevo: {
          codigo: 1056,
          origen: 'Medellín',
          destino: 'Bogotá',
          salida: {
            instante: '2026-11-22T19:00:00.000Z',
            fecha: '22/11/2026',
            hora: '14:00',
            ciudad: 'Medellín',
            zona: 'UTC-5',
          },
        },
        compraNueva: { id: 'nueva-2', codigo: 'R000125' },
      };
      await abrir(r);
      expect(texto(el().querySelector('.viajero__solucion')!)).toContain(
        'Reprogramado para el 22/11/2026 a las 14:00 · Compra R000125',
      );
      expect(texto(el().querySelector('.viajero__enlace')!).trim()).toBe('Ver la compra');
      // Sin motivo no hay bloque «Motivo».
      expect(el().querySelector('.panel__motivo')).toBeNull();
    });

    it('un viajero sin solución no muestra línea', async () => {
      await abrir(base({ etiqueta: 'REALIZADA' }));
      expect(el().querySelector('.viajero__solucion')).toBeNull();
    });

    it('reserva cancelada por V11: nota «sin cobro» con el motivo y sin movimientos', async () => {
      await abrir(
        reserva({
          etiqueta: 'CANCELADA',
          puedeCancelar: false,
          puedePagar: false,
          fechaCancelacion: '2026-11-16T20:00:00.000Z',
          cancelacionAerolinea: { motivo: 'Cierre del aeropuerto.' },
        }),
      );
      expect(texto(el().querySelector('h1')!)).toContain('Reserva R000123');
      expect(texto(el().querySelector('.panel')!)).toContain(
        'La aerolínea canceló este vuelo. La reserva se canceló sin cobro.',
      );
      expect(texto(el().querySelector('.panel__motivo')!)).toContain('Cierre del aeropuerto.');
      expect(el().querySelector('.movimientos')).toBeNull();
      expect(botones().length).toBe(0);
    });

    it('reserva cancelada antes por el cliente: sin la nota de la aerolínea ni motivo', async () => {
      await abrir(
        reserva({
          etiqueta: 'CANCELADA',
          puedeCancelar: false,
          puedePagar: false,
          fechaCancelacion: '2026-11-16T20:00:00.000Z',
        }),
      );
      expect(texto()).not.toContain('La aerolínea canceló este vuelo');
      expect(el().querySelector('.panel__motivo')).toBeNull();
      expect(texto(el().querySelector('.panel__estado')!)).toContain('Reserva cancelada el');
    });

    it('«Viene de la compra …» enlaza a la de origen', async () => {
      await abrir(base({ etiqueta: 'PAGADA', origen: { id: 'origen-1', codigo: 'R000123' } }));
      const enlace = el().querySelector<HTMLAnchorElement>('.detalle__origen a')!;
      expect(texto(enlace).trim()).toBe('Viene de la compra R000123');
      expect(enlace.getAttribute('href')).toBe('/mis-viajes/origen-1');
    });

    it('una compra normal no muestra «Viene de la compra …»', async () => {
      await abrir(base({ etiqueta: 'PAGADA' }));
      expect(el().querySelector('.detalle__origen')).toBeNull();
    });

    it('un enlace a otra compra cambia el :id y recarga el detalle', async () => {
      const r = base({ etiqueta: 'CANCELADA_AEROLINEA', cancelacionAerolinea: { motivo: null } });
      r.viajeros[0].solucion = {
        tipo: 'REUBICAR',
        fecha: '2026-11-16T13:30:00.000Z',
        monto: null,
        tarjeta: null,
        vueloNuevo: null,
        compraNueva: { id: 'nueva-1', codigo: 'R000124' },
      };
      await abrir(r);
      detalle.mockResolvedValue(
        base({
          id: 'nueva-1',
          codigo: 'R000124',
          etiqueta: 'PAGADA',
          origen: { id: ID, codigo: 'R000123' },
        }),
      );
      el().querySelector<HTMLAnchorElement>('.viajero__enlace')!.click();
      await asentar();
      expect(TestBed.inject(Router).url).toBe('/mis-viajes/nueva-1');
      expect(detalle).toHaveBeenLastCalledWith('nueva-1');
      expect(texto(el().querySelector('h1')!)).toContain('Compra R000124');
      expect(texto(el().querySelector('.detalle__origen')!)).toContain(
        'Viene de la compra R000123',
      );
    });

    it('«‹ Volver» regresa a la billetera si se llegó desde ella (H2.8)', async () => {
      detalle.mockReset();
      detalle.mockResolvedValue(base({ etiqueta: 'REALIZADA' }));
      harness = await RouterTestingHarness.create();
      await TestBed.inject(Router).navigateByUrl(`/mis-viajes/${ID}`, {
        state: { volverA: '/billetera' },
      });
      await asentar();
      const volver = el().querySelector<HTMLAnchorElement>('a.detalle__volver')!;
      expect(texto(volver)).toContain('Billetera');
      expect(volver.getAttribute('href')).toBe('/billetera');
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

  it('H2.8: el 404 ya no distingue «detalle no disponible»: siempre «Reserva no encontrada»', async () => {
    await abrir(
      new HttpErrorResponse({
        status: 404,
        error: { codigo: 'NO_ENCONTRADO', mensaje: 'No encontramos esa reserva.' },
      }),
    );
    expect(texto(el().querySelector('h1')!).trim()).toBe('Reserva no encontrada');
    expect(texto()).not.toContain('todavía no está disponible');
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
