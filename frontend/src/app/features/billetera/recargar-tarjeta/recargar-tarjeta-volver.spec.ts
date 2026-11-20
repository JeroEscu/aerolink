import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { BilleteraApiService } from '../../../core/billetera/billetera-api.service';
import { Tarjeta } from '../../../core/modelos/billetera';
import { RecargarTarjeta } from './recargar-tarjeta';

const tarjeta: Tarjeta = {
  id: 't1',
  tipo: 'CREDITO',
  ultimos4: '9032',
  titular: 'Camila Restrepo',
  vencimiento: '2029-03',
  vencida: false,
  saldo: '320000',
};

// El formulario tarda en montarse la primera vez: con la máquina cargada pasa de los 5 s por defecto.
vi.setConfig({ testTimeout: 20_000 });

describe('RecargarTarjeta con ?volver= (C5)', () => {
  const consultar = vi.fn();
  const recargar = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.routeNativeElement as HTMLElement;
  const asentar = async () => {
    for (let i = 0; i < 4; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  };

  async function abrir(volver: string | null): Promise<void> {
    consultar.mockReset();
    recargar.mockReset();
    consultar.mockResolvedValue({ menorDeEdad: false, tarjetas: [tarjeta] });
    recargar.mockResolvedValue({ tarjeta: { ...tarjeta, saldo: '1320000' }, movimiento: {} });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'billetera/tarjetas/:id/recargar', component: RecargarTarjeta }]),
        { provide: BilleteraApiService, useValue: { consultar, recargar } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(true) }) } },
      ],
    });
    harness = await RouterTestingHarness.create();
    const consulta = volver === null ? '' : `?volver=${encodeURIComponent(volver)}`;
    await harness.navigateByUrl(`/billetera/tarjetas/t1/recargar${consulta}`, RecargarTarjeta);
    await asentar();
  }

  async function recargarMil(): Promise<void> {
    const campo = el().querySelector<HTMLInputElement>('#monto')!;
    campo.value = '1000000';
    campo.dispatchEvent(new Event('input'));
    await asentar();
    el().querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await asentar();
  }

  it('C5.2: con éxito vuelve al mismo pago con la tarjeta recargada elegida', async () => {
    await abrir('/pago?origen=carrito');
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await recargarMil();
    expect(recargar).toHaveBeenCalledWith('t1', 1000000);
    expect(navegar).toHaveBeenCalledWith('/pago?origen=carrito', { state: { tarjeta: 't1' } });
  });

  it('C5.3: la miga y «Cancelar» regresan al pago', async () => {
    await abrir('/pago?reservas=a');
    expect(el().querySelector('a.miga')?.getAttribute('href')).toBe('/pago?reservas=a');
    const cancelar = Array.from(el().querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Cancelar'),
    );
    expect(cancelar?.getAttribute('href')).toBe('/pago?reservas=a');
  });

  it('C5.3: sin `volver` sigue yendo a la billetera con el aviso', async () => {
    await abrir(null);
    expect(el().querySelector('a.miga')?.getAttribute('href')).toBe('/billetera');
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await recargarMil();
    expect(navegar.mock.calls[0][0]).toEqual(['/billetera']);
  });

  it('C5.5: un destino que no es de pago se ignora', async () => {
    await abrir('https://evil.com/pago');
    expect(el().querySelector('a.miga')?.getAttribute('href')).toBe('/billetera');
    const porUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await recargarMil();
    expect(porUrl).not.toHaveBeenCalled();
  });
});
