import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Tarjeta } from '../../../core/modelos/billetera';
import { TarjetaBilletera } from './tarjeta-billetera';

const tarjeta = (parcial: Partial<Tarjeta> = {}): Tarjeta => ({
  id: 't1',
  tipo: 'DEBITO',
  ultimos4: '4417',
  titular: 'Camila Restrepo',
  vencimiento: '2028-08',
  vencida: false,
  saldo: '1485000',
  ...parcial,
});

describe('TarjetaBilletera', () => {
  let fixture: ComponentFixture<TarjetaBilletera>;
  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  async function pintar(t: Tarjeta, elegida = false) {
    fixture = TestBed.createComponent(TarjetaBilletera);
    fixture.componentRef.setInput('tarjeta', t);
    fixture.componentRef.setInput('elegida', elegida);
    await fixture.whenStable();
  }

  it('muestra tipo, últimos 4, titular, vencimiento MM/AAAA y saldo', async () => {
    await pintar(tarjeta());
    expect(texto()).toContain('Débito •••• 4417');
    expect(texto()).toContain('Camila Restrepo · Vence 08/2028');
    expect(texto()).toContain('Saldo');
    expect(texto()).toContain('$ 1.485.000');
    expect(texto()).not.toContain('Vencida');
    expect(texto()).not.toContain('No se puede recargar');
  });

  it('la vigente ofrece «Recargar» hacia la pantalla de recarga de esa tarjeta', async () => {
    await pintar(tarjeta());
    const enlace = el().querySelector<HTMLAnchorElement>('a.tarjeta__recargar')!;
    expect(enlace.textContent).toContain('Recargar');
    expect(enlace.getAttribute('href')).toBe('/billetera/tarjetas/t1/recargar');
    expect(enlace.getAttribute('aria-label')).toBe('Recargar Débito •••• 4417');
    // «Recargar» no queda dentro del botón que elige la tarjeta.
    expect(el().querySelector('button a')).toBeNull();
  });

  it('es un botón con aria-pressed que refleja si está elegida y emite su id', async () => {
    await pintar(tarjeta(), true);
    const boton = el().querySelector('button')!;
    expect(boton.getAttribute('aria-pressed')).toBe('true');
    const elegidas: string[] = [];
    fixture.componentInstance.elegir.subscribe((id) => elegidas.push(id));
    boton.click();
    expect(elegidas).toEqual(['t1']);
  });

  it('sin elegir, aria-pressed es false', async () => {
    await pintar(tarjeta(), false);
    expect(el().querySelector('button')!.getAttribute('aria-pressed')).toBe('false');
  });

  it('la vencida lleva la insignia «Vencida» con icono y la nota, y sin «Recargar»', async () => {
    await pintar(tarjeta({ vencida: true, tipo: 'CREDITO' }));
    expect(el().querySelector('.insignia-vencida mat-icon')).not.toBeNull();
    expect(texto()).toContain('Crédito •••• 4417');
    expect(texto()).toContain('Vencida');
    expect(texto()).toContain('No se puede recargar una tarjeta vencida.');
    expect(texto()).not.toContain('Recargar');
    expect(el().querySelector('a')).toBeNull();
  });
});
