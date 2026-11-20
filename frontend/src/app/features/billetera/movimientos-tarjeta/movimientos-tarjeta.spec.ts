import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { BilleteraApiService } from '../../../core/billetera/billetera-api.service';
import {
  Movimiento,
  PaginaMovimientos,
  Tarjeta,
  TipoMovimiento,
} from '../../../core/modelos/billetera';
import { MovimientosTarjeta } from './movimientos-tarjeta';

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

const recarga: Movimiento = {
  id: 'm1',
  tipo: 'RECARGA',
  monto: '300000',
  // 11:45 en Colombia (UTC-5)
  fecha: '2026-11-14T16:45:00.000Z',
  saldoPosterior: '1485000',
  reserva: null,
};
const pago: Movimiento = {
  id: 'm2',
  tipo: 'PAGO',
  monto: '215000',
  // 15:18 en Colombia; en UTC ya es el día siguiente a las 20:18 solo si pasara de medianoche
  fecha: '2026-11-10T20:18:00.000Z',
  saldoPosterior: '1185000',
  reserva: { id: 'res-127', codigo: 'R000127', origen: 'Medellín', destino: 'Bogotá' },
};
const reintegro: Movimiento = {
  id: 'm3',
  tipo: 'REINTEGRO',
  monto: '1100000',
  // 22:30 en Colombia el 14/10, que en UTC es el 15/10
  fecha: '2026-10-15T03:30:00.000Z',
  saldoPosterior: '1380000',
  reserva: { id: 'res-112', codigo: 'R000112', origen: 'Bogotá', destino: 'Cali' },
};

const pagina = (
  elementos: Movimiento[],
  total = elementos.length,
  numero = 1,
): PaginaMovimientos => ({
  elementos,
  total,
  pagina: numero,
  tamano: 10,
});

describe('MovimientosTarjeta', () => {
  let fixture: ComponentFixture<MovimientosTarjeta>;
  const movimientos = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const filas = () => Array.from(el().querySelectorAll('tbody tr'));
  const celdas = (fila: Element) =>
    Array.from(fila.querySelectorAll('td')).map((c) =>
      Array.from(c.childNodes)
        .filter((n) => n.nodeType !== Node.COMMENT_NODE)
        .map((n) => n.textContent?.replace(/\s+/g, ' ').trim())
        .filter((t) => !!t)
        .join(' '),
    );

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function abrir(
    respuesta: PaginaMovimientos | Error,
    entradas: { tarjeta?: Tarjeta; tipo?: TipoMovimiento | null; pagina?: number } = {},
    antes: (f: ComponentFixture<MovimientosTarjeta>) => void = () => undefined,
  ) {
    TestBed.resetTestingModule();
    movimientos.mockReset();
    if (respuesta instanceof Error) {
      movimientos.mockRejectedValue(respuesta);
    } else {
      movimientos.mockResolvedValue(respuesta);
    }
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: BilleteraApiService, useValue: { movimientos } }],
    });
    fixture = TestBed.createComponent(MovimientosTarjeta);
    fixture.componentRef.setInput('tarjeta', entradas.tarjeta ?? tarjeta());
    fixture.componentRef.setInput('tipo', entradas.tipo ?? null);
    fixture.componentRef.setInput('pagina', entradas.pagina ?? 1);
    antes(fixture);
    await asentar();
  }

  it('pide los movimientos de la tarjeta con su página y filtro', async () => {
    await abrir(pagina([recarga]), { tipo: 'PAGO', pagina: 3 });
    expect(movimientos).toHaveBeenCalledWith('t1', 3, 'PAGO');
  });

  it('A22.2: la tabla trae fecha y hora de Colombia, tipo, detalle, monto con signo y saldo después', async () => {
    await abrir(pagina([recarga, pago, reintegro], 23));
    expect(el().querySelectorAll('h2').length).toBe(1);
    expect(texto()).toContain('Movimientos');
    expect(texto()).toContain('Débito •••• 4417');
    const encabezados = Array.from(el().querySelectorAll('thead th')).map((t) =>
      t.textContent?.trim(),
    );
    expect(encabezados).toEqual(['Fecha y hora', 'Tipo', 'Detalle', 'Monto', 'Saldo después']);
    expect(el().querySelectorAll('thead th[scope="col"]').length).toBe(5);
    const [f1, f2, f3] = filas().map(celdas);
    expect(f1).toEqual([
      '14/11/2026 11:45',
      'add Recarga',
      'Recarga de saldo',
      '+ $ 300.000',
      '$ 1.485.000',
    ]);
    expect(f2[0]).toBe('10/11/2026 15:18');
    expect(f2[1]).toBe('north_east Pago');
    expect(f2[3]).toBe('− $ 215.000');
    expect(f2[4]).toBe('$ 1.185.000');
    // La fecha en UTC es el 15/10 pero en Colombia sigue siendo el 14/10 a las 22:30.
    expect(f3[0]).toBe('14/10/2026 22:30');
    expect(f3[1]).toBe('undo Reintegro');
    expect(f3[3]).toBe('+ $ 1.100.000');
  });

  it('C8.1 a C8.3: PAGO y REINTEGRO llevan «Ver detalle del viaje» a su reserva; la RECARGA, no', async () => {
    await abrir(pagina([recarga, pago, reintegro]));
    const detalles = filas().map((f) =>
      f.querySelector('.detalle')?.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(detalles).toEqual([
      'Recarga de saldo',
      'R000127 · Medellín → BogotáVer detalle del viaje',
      'R000112 · Bogotá → CaliVer detalle del viaje',
    ]);
    const enlaces = Array.from(el().querySelectorAll<HTMLAnchorElement>('tbody a'));
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual([
      '/mis-viajes/res-127',
      '/mis-viajes/res-112',
    ]);
    expect(enlaces.map((a) => a.getAttribute('aria-label'))).toEqual([
      'Ver detalle del viaje R000127',
      'Ver detalle del viaje R000112',
    ]);
    // La fila de la recarga no tiene enlace.
    expect(filas()[0].querySelector('a')).toBeNull();
  });

  it('C8.3: el enlace deja en el estado de la navegación que el detalle vuelve a la billetera', async () => {
    await abrir(pagina([pago]));
    const enlace = el().querySelector<HTMLAnchorElement>('tbody a')!;
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    enlace.click();
    const [, extras] = navegar.mock.calls[0];
    expect(extras?.state).toEqual({ volverA: '/billetera' });
  });

  it('en móvil la lista repite cada movimiento con su saldo después', async () => {
    await abrir(pagina([recarga, pago]));
    const items = Array.from(el().querySelectorAll('ul.lista li'));
    expect(items.length).toBe(2);
    const t = (i: number) => items[i].textContent?.replace(/\s+/g, ' ') ?? '';
    expect(t(0)).toContain('Recarga');
    expect(t(0)).toContain('14/11/2026 · 11:45');
    expect(t(0)).toContain('+ $ 300.000');
    expect(t(0)).toContain('Saldo después: $ 1.485.000');
    expect(t(1)).toContain('− $ 215.000');
    expect(t(1)).toContain('R000127 · Medellín → Bogotá');
  });

  it('el contador sigue el filtro y la página: «Mostrando 1–10 de 23 movimientos»', async () => {
    await abrir(pagina([recarga], 23));
    expect(el().querySelector('.contador')?.textContent?.trim()).toBe(
      'Mostrando 1–10 de 23 movimientos',
    );
    await abrir(pagina([recarga], 11), { tipo: 'RECARGA' });
    expect(el().querySelector('.contador')?.textContent?.trim()).toBe(
      'Mostrando 1–10 de 11 recargas',
    );
    await abrir(pagina([pago], 23, 3), { tipo: 'PAGO', pagina: 3 });
    expect(el().querySelector('.contador')?.textContent?.trim()).toBe(
      'Mostrando 21–23 de 23 pagos',
    );
    await abrir(pagina([reintegro], 1), { tipo: 'REINTEGRO' });
    expect(el().querySelector('.contador')?.textContent?.trim()).toBe(
      'Mostrando 1–1 de 1 reintegro',
    );
  });

  it('A22.3: el filtro «Todos / Recargas / Pagos / Reintegros» refleja el tipo y avisa al cambiarlo', async () => {
    await abrir(pagina([recarga], 11), { tipo: 'RECARGA' });
    const grupo = el().querySelector('mat-button-toggle-group')!;
    expect(grupo.getAttribute('aria-label')).toBe('Filtrar los movimientos por tipo');
    const botones = Array.from(
      el().querySelectorAll<HTMLButtonElement>('mat-button-toggle button'),
    );
    expect(botones.map((b) => b.textContent?.trim())).toEqual([
      'Todos',
      'Recargas',
      'Pagos',
      'Reintegros',
    ]);
    expect(botones.map((b) => b.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
      'false',
    ]);
    const cambios: (TipoMovimiento | null)[] = [];
    fixture.componentInstance.cambioTipo.subscribe((t) => cambios.push(t));
    botones[2].click();
    botones[0].click();
    expect(cambios).toEqual(['PAGO', null]);
  });

  it('el paginador numerado avisa la página elegida', async () => {
    await abrir(pagina([recarga], 23));
    expect(
      Array.from(el().querySelectorAll('.paginador__pagina')).map((b) => b.textContent?.trim()),
    ).toEqual(['1', '2', '3']);
    const paginas: number[] = [];
    fixture.componentInstance.cambioPagina.subscribe((p) => paginas.push(p));
    el().querySelectorAll<HTMLButtonElement>('.paginador__pagina')[1].click();
    expect(paginas).toEqual([2]);
  });

  it('con 10 movimientos o menos no hay paginador', async () => {
    await abrir(pagina([recarga], 1));
    expect(el().querySelector('app-paginador-numerado nav')).toBeNull();
  });

  it('una página fuera de rango vuelve a la primera', async () => {
    const paginas: number[] = [];
    await abrir(pagina([], 23, 9), { pagina: 9 }, (f) =>
      f.componentInstance.cambioPagina.subscribe((p) => paginas.push(p)),
    );
    expect(paginas).toEqual([1]);
  });

  it('A22.5: una tarjeta vigente sin movimientos muestra el estado vacío con «Recargar» (HU22-V4)', async () => {
    await abrir(pagina([], 0));
    const vacio = el().querySelector('.vacio')!;
    expect(vacio.textContent).toContain('Esta tarjeta aún no tiene movimientos');
    expect(vacio.textContent).toContain(
      'Aquí verás las recargas, los pagos y los reintegros de la tarjeta.',
    );
    expect(vacio.querySelector('a')?.getAttribute('href')).toBe('/billetera/tarjetas/t1/recargar');
    expect(el().querySelector('table')).toBeNull();
    expect(el().querySelector('app-paginador-numerado nav')).toBeNull();
  });

  it('una tarjeta vencida sin movimientos no ofrece «Recargar»', async () => {
    await abrir(pagina([], 0), { tarjeta: tarjeta({ vencida: true }) });
    expect(el().querySelector('.vacio')?.textContent).toContain(
      'Esta tarjeta aún no tiene movimientos',
    );
    expect(el().querySelector('.vacio a')).toBeNull();
  });

  it('con un filtro sin resultados dice «No hay recargas en esta tarjeta.» y deja volver a todos', async () => {
    await abrir(pagina([], 0), { tipo: 'RECARGA' });
    expect(el().querySelector('.vacio')?.textContent).toContain('No hay recargas en esta tarjeta.');
    const cambios: (TipoMovimiento | null)[] = [];
    fixture.componentInstance.cambioTipo.subscribe((t) => cambios.push(t));
    el().querySelector<HTMLButtonElement>('.vacio button')!.click();
    expect(cambios).toEqual([null]);
  });

  it('A22.6: una tarjeta vencida con movimientos los muestra, incluido el reintegro posterior', async () => {
    await abrir(pagina([reintegro, pago], 2), { tarjeta: tarjeta({ vencida: true }) });
    expect(filas().length).toBe(2);
    expect(celdas(filas()[0])[1]).toBe('undo Reintegro');
    expect(celdas(filas()[0])[3]).toBe('+ $ 1.100.000');
  });

  it('cambiar de tarjeta, de filtro o de página vuelve a pedir los movimientos', async () => {
    await abrir(pagina([recarga]));
    expect(movimientos).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('tarjeta', tarjeta({ id: 't2' }));
    await asentar();
    expect(movimientos).toHaveBeenLastCalledWith('t2', 1, null);
    fixture.componentRef.setInput('tipo', 'PAGO');
    await asentar();
    expect(movimientos).toHaveBeenLastCalledWith('t2', 1, 'PAGO');
    fixture.componentRef.setInput('pagina', 2);
    await asentar();
    expect(movimientos).toHaveBeenLastCalledWith('t2', 2, 'PAGO');
  });

  it('si falla muestra el error con «Reintentar», que vuelve a pedirlos', async () => {
    await abrir(new Error('x'));
    expect(el().querySelector('.carga-error [role="alert"]')).not.toBeNull();
    movimientos.mockResolvedValue(pagina([recarga]));
    el().querySelector<HTMLButtonElement>('.carga-error button')?.click();
    await asentar();
    expect(movimientos).toHaveBeenCalledTimes(2);
    expect(filas().length).toBe(1);
    expect(el().querySelector('.carga-error')).toBeNull();
  });
});
