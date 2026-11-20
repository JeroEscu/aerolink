import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { reserva } from '../../../core/reservas/reservas-prueba';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { SesionService } from '../../../core/sesion/sesion.service';
import { ReservaConfirmada, idsDeUrl } from './reserva-confirmada';
import { convertToParamMap } from '@angular/router';

const ID_A = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const ID_B = '8a7b6c5d-4e3f-4a2b-8c1d-0e9f8a7b6c5d';

describe('ReservaConfirmada (HU-15, R3)', () => {
  const detalle = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function abrir(url: string): Promise<void> {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, ReservaConfirmada);
    await asentar();
  }

  beforeEach(() => {
    detalle.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'reservar/confirmada', component: ReservaConfirmada }]),
        { provide: ReservasApiService, useValue: { detalle } },
      ],
    });
    TestBed.inject(SesionService).usuario.set({
      id: 'u1',
      usuario: 'camila',
      correo: 'camila@example.test',
      tipo: 'CLIENTE',
      estado: 'ACTIVO',
      nombres: 'Camila',
      apellidos: 'Restrepo',
      imagenPerfil: null,
    });
  });

  it('idsDeUrl solo toma identificadores con forma de UUID, sin repetir y máximo diez (las del carrito)', () => {
    expect(idsDeUrl(convertToParamMap({ ids: `${ID_A},${ID_B}` }))).toEqual([ID_A, ID_B]);
    expect(idsDeUrl(convertToParamMap({ ids: `${ID_A},${ID_A}` }))).toEqual([ID_A]);
    expect(idsDeUrl(convertToParamMap({ ids: `malo,${ID_A}` }))).toEqual([ID_A]);
    expect(idsDeUrl(convertToParamMap({}))).toEqual([]);
    const once = Array.from(
      { length: 11 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    );
    expect(idsDeUrl(convertToParamMap({ ids: once.join(',') }))).toEqual(once.slice(0, 10));
  });

  it('R3.2: una tarjeta con la etiqueta, el código, el plazo y el total', async () => {
    detalle.mockResolvedValue(reserva());
    await abrir(`/reservar/confirmada?ids=${ID_A}`);
    expect(detalle).toHaveBeenCalledWith(ID_A);
    expect(texto(el().querySelector('h1')!)).toBe('Reserva confirmada');
    const tarjetas = el().querySelectorAll('.reserva');
    expect(tarjetas.length).toBe(1);
    const t = texto(tarjetas[0]);
    expect(t).toContain('Reservada');
    expect(t).toContain('Vuelo 1055');
    expect(t).toContain('Medellín → Bogotá');
    expect(t).toContain('26/11/2026 · 06:40');
    expect(t).toContain('Económica');
    expect(t).toContain('2 pasajeros');
    expect(t).toContain('Paga antes del 17/11/2026 a las 09:41');
    expect(t).toContain('$ 306.000');
    expect(texto(tarjetas[0].querySelector('.codigo-reserva')!)).toBe('R000123');
  });

  it('R3.3: con ida y vuelta, una tarjeta por reserva', async () => {
    detalle.mockImplementation(async (id: string) =>
      id === ID_A
        ? reserva({ id: ID_A, codigo: 'R000123' })
        : reserva({ id: ID_B, codigo: 'R000124' }),
    );
    await abrir(`/reservar/confirmada?ids=${ID_A},${ID_B}`);
    const codigos = Array.from(el().querySelectorAll('.reserva .codigo-reserva')).map((c) =>
      texto(c),
    );
    expect(codigos).toEqual(['R000123', 'R000124']);
    expect(texto()).toContain('Tus reservas quedaron listas.');
    expect(texto()).toContain('Enviamos los códigos de reserva a');
  });

  it('avisa que el código llegó al correo de la sesión, con «Ver mis viajes»', async () => {
    detalle.mockResolvedValue(reserva());
    await abrir(`/reservar/confirmada?ids=${ID_A}`);
    expect(texto(el().querySelector('.confirmada__correo')!)).toContain(
      'Enviamos el código de reserva a camila@example.test.',
    );
    const enlace = Array.from(el().querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Ver mis viajes'),
    );
    expect(enlace?.getAttribute('href')).toBe('/mis-viajes');
  });

  it('C1.6: «Pagar ahora» lleva al pago de las reservas mostradas (Q3)', async () => {
    detalle.mockImplementation(async (id: string) =>
      id === ID_A
        ? reserva({ id: ID_A, codigo: 'R000123' })
        : reserva({ id: ID_B, codigo: 'R000124' }),
    );
    await abrir(`/reservar/confirmada?ids=${ID_A},${ID_B}`);
    const enlace = Array.from(el().querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Pagar ahora'),
    );
    expect(enlace?.getAttribute('href')).toBe(`/pago?reservas=${ID_A},${ID_B}`);
    expect(enlace?.classList).toContain('mat-mdc-unelevated-button');
    expect(texto()).not.toContain('Completar el pago');
  });

  it('C1.6: con una reserva, «Pagar ahora» lleva solo esa', async () => {
    detalle.mockResolvedValue(reserva({ id: ID_A }));
    await abrir(`/reservar/confirmada?ids=${ID_A}`);
    const enlace = Array.from(el().querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Pagar ahora'),
    );
    expect(enlace?.getAttribute('href')).toBe(`/pago?reservas=${ID_A}`);
  });

  it('P2: el aviso dice «Guardamos los cupos», nunca «retener»', async () => {
    detalle.mockResolvedValue(reserva());
    await abrir(`/reservar/confirmada?ids=${ID_A}`);
    expect(texto()).toContain('Guardamos los cupos y congelamos el precio');
    expect(texto()).not.toMatch(/ret[eu]v/i);
  });

  it('un id ajeno (404) muestra el estado «no encontrada»', async () => {
    detalle.mockRejectedValue(
      new HttpErrorResponse({
        status: 404,
        error: { codigo: 'NO_ENCONTRADO', mensaje: 'No encontramos esa reserva.' },
      }),
    );
    await abrir(`/reservar/confirmada?ids=${ID_A}`);
    expect(texto(el().querySelector('h1')!)).toBe('Reserva no encontrada');
    expect(texto()).toContain('No encontramos esa reserva.');
    expect(el().querySelectorAll('.reserva').length).toBe(0);
  });

  it('sin ids válidos muestra «no encontrada» sin llamar a la API', async () => {
    await abrir('/reservar/confirmada?ids=malo');
    expect(detalle).not.toHaveBeenCalled();
    expect(texto()).toContain('No encontramos esa reserva.');
  });

  it('un error de red muestra el mensaje y deja reintentar', async () => {
    detalle.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await abrir(`/reservar/confirmada?ids=${ID_A}`);
    expect(texto()).toContain('No hay conexión con el servidor.');
    detalle.mockResolvedValue(reserva());
    Array.from(el().querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent?.includes('Reintentar'))!
      .click();
    await asentar();
    expect(el().querySelectorAll('.reserva').length).toBe(1);
  });

  it('el foco queda en el título al terminar de cargar', async () => {
    detalle.mockResolvedValue(reserva());
    await abrir(`/reservar/confirmada?ids=${ID_A}`);
    await vi.waitFor(() => expect(document.activeElement).toBe(el().querySelector('h1')));
  });
});
