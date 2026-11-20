import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { BilleteraApiService } from '../../../core/billetera/billetera-api.service';
import { Tarjeta } from '../../../core/modelos/billetera';
import { RegistrarTarjeta } from './registrar-tarjeta';

const creada: Tarjeta = {
  id: 'nueva-1',
  tipo: 'CREDITO',
  ultimos4: '9032',
  titular: 'Camila Restrepo',
  vencimiento: '2029-03',
  vencida: false,
  saldo: '320000',
};

const validos = {
  tipo: 'CREDITO',
  numero: '5412 7500 1234 9032',
  mes: 3,
  anio: 2029,
  titular: 'Camila Restrepo',
  saldo: '320.000',
};

// El formulario tarda en montarse la primera vez: con la máquina cargada pasa de los 5 s por defecto.
vi.setConfig({ testTimeout: 20_000 });

describe('RegistrarTarjeta con ?volver= (C5)', () => {
  const consultar = vi.fn();
  const registrar = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.routeNativeElement as HTMLElement;

  async function abrir(volver: string | null): Promise<void> {
    consultar.mockReset();
    registrar.mockReset();
    consultar.mockResolvedValue({ menorDeEdad: false, tarjetas: [] });
    registrar.mockResolvedValue(creada);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'billetera/registrar-tarjeta', component: RegistrarTarjeta }]),
        { provide: BilleteraApiService, useValue: { consultar, registrar } },
      ],
    });
    harness = await RouterTestingHarness.create();
    const consulta = volver === null ? '' : `?volver=${encodeURIComponent(volver)}`;
    await harness.navigateByUrl(`/billetera/registrar-tarjeta${consulta}`, RegistrarTarjeta);
    for (let i = 0; i < 4; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function registrarConDatosValidos(): Promise<void> {
    (
      harness.routeDebugElement!.componentInstance as unknown as {
        formulario: { patchValue(v: object): void };
      }
    ).formulario.patchValue(validos);
    el().querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    for (let i = 0; i < 4; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-18T15:00:00Z'));
  });

  afterEach(() => vi.useRealTimers());

  it('C5.1: con éxito vuelve al mismo pago con la tarjeta nueva elegida', async () => {
    await abrir('/pago?origen=carrito');
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await registrarConDatosValidos();
    expect(registrar).toHaveBeenCalledTimes(1);
    expect(navegar).toHaveBeenCalledWith('/pago?origen=carrito', { state: { tarjeta: 'nueva-1' } });
  });

  it('C5.3: la miga y «Cancelar» regresan al pago sin cambios', async () => {
    await abrir('/pago?reservas=a,b');
    const miga = el().querySelector<HTMLAnchorElement>('a.miga')!;
    expect(miga.getAttribute('href')).toBe('/pago?reservas=a,b');
    expect(miga.textContent).toContain('Pago');
    const cancelar = Array.from(el().querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Cancelar'),
    );
    expect(cancelar?.getAttribute('href')).toBe('/pago?reservas=a,b');
    expect(registrar).not.toHaveBeenCalled();
  });

  it('C5.3: sin `volver` sigue yendo a la billetera, como en la 016', async () => {
    await abrir(null);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    expect(el().querySelector('a.miga')?.getAttribute('href')).toBe('/billetera');
    await registrarConDatosValidos();
    expect(navegar.mock.calls[0][0]).toEqual(['/billetera']);
  });

  it.each(['https://evil.com/pago', '//evil.com', '/billetera', '/mis-viajes'])(
    'C5.5: un destino que no es de pago (%s) se ignora y se vuelve a /billetera',
    async (volver) => {
      await abrir(volver);
      expect(el().querySelector('a.miga')?.getAttribute('href')).toBe('/billetera');
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const porUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      await registrarConDatosValidos();
      expect(navegar).toHaveBeenCalled();
      expect(porUrl).not.toHaveBeenCalled();
    },
  );
});
