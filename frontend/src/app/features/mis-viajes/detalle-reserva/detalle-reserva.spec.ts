import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { reserva } from '../../../core/reservas/reservas-prueba';
import { Reserva } from '../../../core/modelos/reserva';
import { DetalleReserva } from './detalle-reserva';

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

describe('DetalleReserva (HU19-V6)', () => {
  const detalle = vi.fn();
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
        provideRouter([{ path: 'mis-viajes/:id', component: DetalleReserva }]),
        { provide: ReservasApiService, useValue: { detalle } },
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
    expect(panel).toContain('$ 153.000');
    const filas = Array.from(el().querySelectorAll('.panel__fila')).map((f) => [
      texto(f.querySelector('dt')!),
      texto(f.querySelector('dd')!).trim(),
    ]);
    expect(filas[1]).toEqual(['Pasajeros', '2']);
    expect(panel).toContain('Total de la reserva');
    expect(panel).toContain('$ 306.000');
    expect(panel).toContain('Paga antes del 17/11/2026 a las 09:41');
    expect(panel).toContain('El precio quedó congelado cuando reservaste.');
  });

  it('sin «Pagar» ni «Cancelar reserva» en esta feature (T18 va sin cancelar)', async () => {
    await abrir(reserva());
    expect(texto()).not.toContain('Pagar');
    expect(el().querySelectorAll('.panel button').length).toBe(0);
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

  it('R5.7: un 404 dice «No encontramos esa reserva.» con el enlace de volver', async () => {
    await abrir(
      new HttpErrorResponse({
        status: 404,
        error: { codigo: 'NO_ENCONTRADO', mensaje: 'No encontramos esa reserva.' },
      }),
    );
    expect(texto(el().querySelector('h1')!)).toBe('Reserva no encontrada');
    expect(texto()).toContain('No encontramos esa reserva.');
    const enlace = Array.from(el().querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Volver a Mis viajes'),
    );
    expect(enlace?.getAttribute('href')).toBe('/mis-viajes');
    expect(el().querySelector('.panel')).toBeNull();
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
