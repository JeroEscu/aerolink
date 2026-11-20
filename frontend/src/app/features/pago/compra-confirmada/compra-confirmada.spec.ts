import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { Reserva } from '../../../core/modelos/reserva';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { reserva } from '../../../core/reservas/reservas-prueba';
import { CompraConfirmada } from './compra-confirmada';

const ID_A = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const ID_B = '4a3c9d2f-6b5e-4f70-8c8b-2d3e4f5a6b7c';

const compra = (id: string, codigo: string, parcial: Partial<Reserva> = {}): Reserva =>
  reserva({
    id,
    codigo,
    etiqueta: 'PAGADA',
    puedeCancelar: false,
    puedePagar: false,
    fechaVencimiento: null,
    movimientos: [
      {
        tipo: 'PAGO',
        monto: '306000',
        fecha: '2026-11-14T23:20:00.000Z',
        tarjeta: { tipo: 'DEBITO', ultimos4: '4417' },
      },
    ],
    ...parcial,
  });

describe('CompraConfirmada (HU17-V14, C6)', () => {
  const detalle = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function abrir(url: string): Promise<void> {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  beforeEach(() => {
    detalle.mockReset();
    detalle.mockImplementation(async (id: string) =>
      id === ID_A ? compra(ID_A, 'R000123') : compra(ID_B, 'R000124', { total: '330000' }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'pago/confirmada', component: CompraConfirmada }]),
        { provide: ReservasApiService, useValue: { detalle } },
      ],
    });
  });

  it('C6.1: «Compra confirmada», una tarjeta por vuelo con «Pagado», ruta, datos, código y lo pagado', async () => {
    await abrir(`/pago/confirmada?ids=${ID_A},${ID_B}`);
    expect(texto(el().querySelector('h1')!)).toBe('Compra confirmada');
    expect(texto()).toContain(
      'Tus tiquetes quedaron emitidos. Cada vuelo tiene su código de reserva.',
    );
    const tarjetas = Array.from(el().querySelectorAll('.reserva'));
    expect(tarjetas.length).toBe(2);
    const t = texto(tarjetas[0]);
    expect(t).toContain('Pagado');
    expect(t).toContain('Vuelo 1055');
    expect(t).toContain('Medellín → Bogotá');
    expect(t).toContain('26/11/2026 · 06:40 · Económica · 2 pasajeros');
    expect(t).toContain('Pagado por este vuelo');
    expect(t).toContain('$ 306.000');
    expect(texto(tarjetas[0].querySelector('.codigo-reserva')!)).toBe('R000123');
    expect(texto(tarjetas[1].querySelector('.codigo-reserva')!)).toBe('R000124');
  });

  it('C6.1: total pagado y tarjeta usada (del primer PAGO al recargar)', async () => {
    await abrir(`/pago/confirmada?ids=${ID_A},${ID_B}`);
    const resumen = texto(el().querySelector('.resumen')!);
    expect(resumen).toContain('Total pagado$ 636.000');
    expect(resumen).toContain('Tarjeta usadaDébito •••• 4417');
  });

  it('P3: el aviso del correo y «El asiento lo eliges en el check-in.»', async () => {
    await abrir(`/pago/confirmada?ids=${ID_A}`);
    expect(texto()).toContain('Enviamos los códigos de reserva a tu correo y al de cada viajero.');
    expect(texto()).toContain('El asiento lo eliges en el check-in.');
    expect(texto()).not.toContain('se asigna en el check-in');
  });

  it('«Ver mis viajes» abre la pestaña Compras', async () => {
    await abrir(`/pago/confirmada?ids=${ID_A}`);
    const enlace = Array.from(el().querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Ver mis viajes'),
    );
    expect(enlace?.getAttribute('href')).toBe('/mis-viajes?pestana=compras');
  });

  it('recargar la vuelve a mostrar: se carga por id con GET /reservas/:id', async () => {
    await abrir(`/pago/confirmada?ids=${ID_A}`);
    expect(detalle).toHaveBeenCalledWith(ID_A);
    expect(el().querySelector('.codigo-reserva')).not.toBeNull();
  });

  it('con una sola compra no pinta «Tarjeta usada» si no hay movimiento PAGO', async () => {
    detalle.mockResolvedValue(compra(ID_A, 'R000123', { movimientos: [] }));
    await abrir(`/pago/confirmada?ids=${ID_A}`);
    expect(texto(el().querySelector('.resumen')!)).not.toContain('Tarjeta usada');
  });

  it('un id ajeno (404) dice «No encontramos esa compra.» con enlaces', async () => {
    detalle.mockRejectedValue(
      new HttpErrorResponse({
        status: 404,
        error: { codigo: 'NO_ENCONTRADO', mensaje: 'No encontramos esa reserva.' },
      }),
    );
    await abrir(`/pago/confirmada?ids=${ID_A}`);
    expect(texto(el().querySelector('h1')!)).toBe('Compra no encontrada');
    expect(texto()).toContain('No encontramos esa compra.');
    expect(el().querySelector('.reserva')).toBeNull();
  });

  it('sin ids válidos dice que no encontró la compra, sin llamar a la API', async () => {
    await abrir('/pago/confirmada?ids=malo');
    expect(detalle).not.toHaveBeenCalled();
    expect(texto(el().querySelector('h1')!)).toBe('Compra no encontrada');
  });

  it('un error de red muestra el mensaje y permite reintentar', async () => {
    detalle.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    await abrir(`/pago/confirmada?ids=${ID_A}`);
    expect(texto()).toContain('No hay conexión con el servidor.');
    detalle.mockResolvedValue(compra(ID_A, 'R000123'));
    Array.from(el().querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Reintentar'))!
      .click();
    for (let i = 0; i < 4; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
    expect(el().querySelector('.codigo-reserva')).not.toBeNull();
  });
});
