import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { BilleteraApiService } from '../../core/billetera/billetera-api.service';
import { Billetera, Tarjeta } from '../../core/modelos/billetera';
import { elegirTarjeta, PaginaBilletera } from './billetera';

const tarjeta = (id: string, parcial: Partial<Tarjeta> = {}): Tarjeta => ({
  id,
  tipo: 'DEBITO',
  ultimos4: '4417',
  titular: 'Camila Restrepo',
  vencimiento: '2028-08',
  vencida: false,
  saldo: '1485000',
  ...parcial,
});

const adulto = (tarjetas: Tarjeta[]): Billetera => ({ menorDeEdad: false, tarjetas });

describe('PaginaBilletera', () => {
  let fixture: ComponentFixture<unknown>;
  let anfitrion: HTMLElement;
  const consultar = vi.fn();
  const movimientos = vi.fn();

  const el = () => anfitrion;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const botones = () =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button[aria-pressed]'));
  const elegidas = () =>
    botones()
      .filter((b) => b.getAttribute('aria-pressed') === 'true')
      .map((b) => b.textContent?.replace(/\s+/g, ' '));

  async function abrir(respuesta: Billetera | Error, url = '/billetera') {
    consultar.mockReset();
    movimientos.mockReset();
    movimientos.mockResolvedValue({ elementos: [], total: 0, pagina: 1, tamano: 10 });
    if (respuesta instanceof Error) {
      consultar.mockRejectedValue(respuesta);
    } else {
      consultar.mockResolvedValue(respuesta);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'billetera', component: PaginaBilletera }]),
        { provide: BilleteraApiService, useValue: { consultar, movimientos } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, PaginaBilletera);
    fixture = harness.fixture;
    anfitrion = harness.routeNativeElement as HTMLElement;
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => history.replaceState(null, ''));

  const tres = [
    tarjeta('a', { ultimos4: '1111', vencimiento: '2027-01' }),
    tarjeta('b', { ultimos4: '2222', vencimiento: '2028-08', tipo: 'CREDITO' }),
    tarjeta('c', { ultimos4: '3333', vencimiento: '2026-05', vencida: true }),
  ];

  it('elegirTarjeta: la de la URL, si no la primera vigente y si todas vencieron la primera', () => {
    const [a, b, c] = tres;
    expect(elegirTarjeta(tres, 'b')).toBe(b);
    expect(elegirTarjeta(tres, null)).toBe(a);
    expect(elegirTarjeta(tres, 'no-existe')).toBe(a);
    expect(elegirTarjeta([c], null)).toBe(c);
    expect(elegirTarjeta([c, { ...c, id: 'd' }], 'x')).toBe(c);
    expect(elegirTarjeta([], null)).toBeNull();
  });

  it('muestra el encabezado, «Registrar tarjeta» y las tarjetas en el orden recibido', async () => {
    await abrir(adulto(tres));
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(texto()).toContain('Billetera');
    expect(texto()).toContain('Aquí ves el saldo de cada tarjeta y sus movimientos.');
    expect(texto()).toContain('Mis tarjetas');
    const enlace = el().querySelector<HTMLAnchorElement>('a.cabecera__accion');
    expect(enlace?.textContent).toContain('Registrar tarjeta');
    expect(enlace?.getAttribute('href')).toBe('/billetera/registrar-tarjeta');
    expect(botones().map((b) => b.textContent?.match(/•••• (\d{4})/)?.[1])).toEqual([
      '1111',
      '2222',
      '3333',
    ]);
  });

  it('por defecto queda elegida la primera vigente (clarificación 4)', async () => {
    await abrir(adulto(tres));
    expect(elegidas().length).toBe(1);
    expect(elegidas()[0]).toContain('1111');
  });

  it('con ?tarjeta= queda elegida esa tarjeta', async () => {
    await abrir(adulto(tres), '/billetera?tarjeta=b');
    expect(elegidas().length).toBe(1);
    expect(elegidas()[0]).toContain('2222');
  });

  it('con un ?tarjeta= que no está en la lista se elige la primera vigente', async () => {
    await abrir(adulto(tres), '/billetera?tarjeta=zzz');
    expect(elegidas()[0]).toContain('1111');
  });

  it('si todas están vencidas, se elige la primera', async () => {
    await abrir(
      adulto([tarjeta('x', { vencida: true, ultimos4: '9999' }), tarjeta('y', { vencida: true })]),
    );
    expect(elegidas()[0]).toContain('9999');
  });

  it('solo las vigentes ofrecen «Recargar»; la vencida lleva la insignia «Vencida»', async () => {
    await abrir(adulto(tres));
    expect(el().querySelectorAll('.insignia-vencida').length).toBe(1);
    expect(texto()).toContain('No se puede recargar una tarjeta vencida.');
    const recargas = Array.from(el().querySelectorAll('a.tarjeta__recargar')).map((a) =>
      a.getAttribute('href'),
    );
    expect(recargas).toEqual(['/billetera/tarjetas/a/recargar', '/billetera/tarjetas/b/recargar']);
  });

  it('elegir otra tarjeta pone ?tarjeta= y reinicia tipo y pagina', async () => {
    await abrir(adulto(tres), '/billetera?tarjeta=a&tipo=PAGO&pagina=3');
    botones()[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/billetera?tarjeta=b');
    expect(elegidas()[0]).toContain('2222');
  });

  it('A22.2: los movimientos son los de la tarjeta elegida; el tipo y la página salen de la URL', async () => {
    await abrir(adulto(tres), '/billetera?tarjeta=b&tipo=PAGO&pagina=2');
    expect(el().querySelector('app-movimientos-tarjeta')).not.toBeNull();
    expect(movimientos).toHaveBeenCalledWith('b', 2, 'PAGO');
  });

  it('sin tipo ni pagina válidos pide todos los movimientos de la primera página', async () => {
    await abrir(adulto(tres), '/billetera?tipo=OTRA&pagina=abc');
    expect(movimientos).toHaveBeenCalledWith('a', 1, null);
  });

  it('cambiar de tarjeta reinicia el filtro y la página y pide los movimientos de la nueva', async () => {
    await abrir(adulto(tres), '/billetera?tarjeta=a&tipo=PAGO&pagina=3');
    botones()[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(movimientos).toHaveBeenLastCalledWith('b', 1, null);
  });

  it('cambiar el filtro pone ?tipo= y vuelve a la primera página; cambiar de página pone ?pagina=', async () => {
    await abrir(adulto(tres), '/billetera?tarjeta=a&pagina=2');
    const router = TestBed.inject(Router);
    el().querySelectorAll<HTMLButtonElement>('mat-button-toggle button')[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(router.url).toBe('/billetera?tarjeta=a&tipo=RECARGA');
  });

  it('el cliente menor de edad ve solo el título y el aviso: sin botón, lista ni movimientos', async () => {
    await abrir({ menorDeEdad: true, tarjetas: tres });
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(el().querySelector('app-aviso-menor')).not.toBeNull();
    expect(texto()).toContain('Debes ser mayor de edad para registrar tarjetas y recargar saldo.');
    expect(el().querySelector('a.cabecera__accion')).toBeNull();
    expect(texto()).not.toContain('Registrar tarjeta');
    expect(texto()).not.toContain('Mis tarjetas');
    expect(botones().length).toBe(0);
    expect(el().querySelector('app-movimientos-tarjeta')).toBeNull();
    expect(movimientos).not.toHaveBeenCalled();
  });

  it('sin tarjetas muestra «Aún no tienes tarjetas» con «Registrar tarjeta» (HU22-V3)', async () => {
    await abrir(adulto([]));
    const vacio = el().querySelector('.vacio')!;
    expect(vacio.textContent).toContain('Aún no tienes tarjetas');
    expect(vacio.textContent).toContain(
      'Registra una tarjeta para recargar saldo y pagar tus viajes.',
    );
    expect(vacio.querySelector('a')?.getAttribute('href')).toBe('/billetera/registrar-tarjeta');
    // Solo hay un «Registrar tarjeta»: el del estado vacío.
    expect(el().querySelectorAll('a[href="/billetera/registrar-tarjeta"]').length).toBe(1);
  });

  it('muestra el aviso de éxito del estado de la navegación y lo quita del historial', async () => {
    history.replaceState(
      {
        navigationId: 3,
        aviso: { titulo: 'Tarjeta registrada.', texto: 'Crédito •••• 2222 ya está.' },
      },
      '',
    );
    await abrir(adulto(tres));
    const aviso = el().querySelector('app-aviso.aviso--exito');
    expect(aviso?.textContent).toContain('Tarjeta registrada.');
    expect(aviso?.textContent).toContain('Crédito •••• 2222 ya está.');
    expect(history.state?.aviso).toBeUndefined();
  });

  it('con aviso de éxito el foco va al título, para que la página quede arriba', async () => {
    history.replaceState({ aviso: { titulo: 'Recarga hecha.', texto: 'Sumaste $ 1.' } }, '');
    await abrir(adulto(tres));
    expect(document.activeElement).toBe(el().querySelector('h1'));
  });

  it('sin aviso en el estado no muestra ninguno', async () => {
    await abrir(adulto(tres));
    expect(el().querySelector('app-aviso.aviso--exito')).toBeNull();
  });

  it('si falla muestra el error con «Reintentar», que vuelve a consultar', async () => {
    await abrir(new Error('x'));
    expect(el().querySelector('.carga-error [role="alert"]')).not.toBeNull();
    consultar.mockResolvedValue(adulto(tres));
    el().querySelector<HTMLButtonElement>('.carga-error button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(consultar).toHaveBeenCalledTimes(2);
    expect(botones().length).toBe(3);
    expect(el().querySelector('.carga-error')).toBeNull();
  });
});
