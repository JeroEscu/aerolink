import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { PaginaReservas } from '../../core/modelos/reserva';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import { reservaLista } from '../../core/reservas/reservas-prueba';
import { ID_AVISO_PESTANAS, MisViajes, paginaDeUrl } from './mis-viajes';

function pagina(
  elementos: ReturnType<typeof reservaLista>[],
  total = elementos.length,
  numero = 1,
): PaginaReservas {
  return { elementos, total, pagina: numero, tamano: 10 };
}

const doce = (desde: number, cuantas: number) =>
  Array.from({ length: cuantas }, (_, i) =>
    reservaLista({ id: `id-${desde + i}`, codigo: `R${String(desde + i).padStart(6, '0')}` }),
  );

describe('MisViajes (HU-15, R5)', () => {
  const listar = vi.fn();
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ');
  const tarjetas = () => Array.from(el().querySelectorAll('app-tarjeta-reserva'));
  const pestanas = () =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('mat-button-toggle button'));
  const pestana = (t: string) => pestanas().find((b) => b.textContent?.includes(t))!;

  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function abrir(respuesta: PaginaReservas | Error, url = '/mis-viajes'): Promise<void> {
    listar.mockReset();
    if (respuesta instanceof HttpErrorResponse) {
      listar.mockRejectedValue(respuesta);
    } else {
      listar.mockResolvedValue(respuesta);
    }
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, MisViajes);
    await asentar();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'mis-viajes', component: MisViajes }]),
        { provide: ReservasApiService, useValue: { listar } },
      ],
    });
  });

  it('paginaDeUrl: un entero de 1 en adelante; todo lo demás es la página 1', () => {
    expect(paginaDeUrl('3')).toBe(3);
    expect(paginaDeUrl(null)).toBe(1);
    expect(paginaDeUrl('0')).toBe(1);
    expect(paginaDeUrl('-2')).toBe(1);
    expect(paginaDeUrl('abc')).toBe(1);
    expect(paginaDeUrl('2.5')).toBe(1);
  });

  describe('pestañas (clarificación 1)', () => {
    beforeEach(() =>
      abrir(pagina([reservaLista(), reservaLista({ id: 'otra', codigo: 'R000124' })])),
    );

    it('tres pestañas con el conteo de Reservas', () => {
      const grupo = el().querySelector('mat-button-toggle-group')!;
      expect(grupo.getAttribute('aria-label')).toBe('Secciones de Mis viajes');
      expect(pestanas().map((b) => texto(b).trim())).toEqual([
        'Reservas (2)',
        'Compras',
        'Historial',
      ]);
      expect(pestana('Reservas').getAttribute('aria-checked')).toBe('true');
    });

    it('Compras e Historial están deshabilitadas pero accesibles (aria-disabled, enfocables y descritas)', () => {
      for (const nombre of ['Compras', 'Historial']) {
        const b = pestana(nombre);
        expect(b.getAttribute('aria-disabled')).toBe('true');
        expect(b.disabled).toBe(false);
        expect(b.tabIndex).toBeGreaterThanOrEqual(0);
        expect(b.getAttribute('aria-describedby')).toBe(ID_AVISO_PESTANAS);
        b.focus();
        expect(document.activeElement).toBe(b);
      }
      expect(pestana('Reservas').getAttribute('aria-disabled')).not.toBe('true');
    });

    it('el aviso al que apuntan dice que llegan pronto', () => {
      const aviso = el().querySelector(`#${ID_AVISO_PESTANAS}`);
      expect(aviso).not.toBeNull();
      expect(texto(aviso!)).toContain(
        'Compras e Historial llegan pronto. Por ahora puedes ver y cancelar tus reservas.',
      );
    });

    it('pulsar una pestaña deshabilitada no hace nada', () => {
      pestana('Compras').click();
      pestana('Historial').click();
      expect(pestana('Reservas').getAttribute('aria-checked')).toBe('true');
      expect(pestana('Compras').getAttribute('aria-checked')).not.toBe('true');
      expect(listar).toHaveBeenCalledTimes(1);
    });
  });

  it('R5.2: lista las tarjetas en el orden que llega y no ofrece «Pagar»', async () => {
    await abrir(
      pagina([
        reservaLista({ id: 'a', codigo: 'R000130' }),
        reservaLista({ id: 'b', codigo: 'R000129' }),
      ]),
    );
    expect(listar).toHaveBeenCalledWith(1);
    expect(tarjetas().map((t) => texto(t.querySelector('.codigo-reserva')!))).toEqual([
      'R000130',
      'R000129',
    ]);
    expect(texto()).not.toContain('Pagar');
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(texto(el().querySelector('h1')!)).toBe('Mis viajes');
  });

  it('R5.4: con 12 reservas muestra 10 y el paginador; la página 2 pide ?pagina=2', async () => {
    await abrir(pagina(doce(1, 10), 12));
    expect(tarjetas().length).toBe(10);
    expect(texto(el().querySelector('mat-button-toggle')!)).toContain('Reservas (12)');
    const paginador = el().querySelector('app-paginador-numerado')!;
    expect(paginador).not.toBeNull();
    const dos = Array.from(paginador.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === '2',
    )!;
    listar.mockResolvedValue(pagina(doce(11, 2), 12, 2));
    dos.click();
    await asentar();
    expect(TestBed.inject(Router).url).toBe('/mis-viajes?pagina=2');
    expect(listar).toHaveBeenLastCalledWith(2);
    expect(tarjetas().length).toBe(2);
  });

  it('abre directamente la página de ?pagina=', async () => {
    await abrir(pagina(doce(11, 2), 12, 2), '/mis-viajes?pagina=2');
    expect(listar).toHaveBeenCalledWith(2);
    expect(tarjetas().length).toBe(2);
  });

  it('con 10 reservas o menos no hay paginador de más páginas', async () => {
    await abrir(pagina(doce(1, 3)));
    const paginas = Array.from(el().querySelectorAll('app-paginador-numerado button')).filter((b) =>
      /^\d+$/.test(b.textContent?.trim() ?? ''),
    );
    expect(paginas.length).toBeLessThanOrEqual(1);
  });

  it('una página que ya no existe pasa a la última', async () => {
    listar.mockReset();
    listar.mockResolvedValueOnce(pagina([], 11, 3)).mockResolvedValue(pagina(doce(11, 1), 11, 2));
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/mis-viajes?pagina=3', MisViajes);
    await asentar();
    expect(TestBed.inject(Router).url).toBe('/mis-viajes?pagina=2');
    expect(tarjetas().length).toBe(1);
  });

  it('R5.5: sin reservas vigentes muestra el vacío con el enlace a buscar vuelos', async () => {
    await abrir(pagina([]));
    const vacio = el().querySelector('.vacio')!;
    expect(texto(vacio)).toContain('No tienes reservas vigentes');
    expect(texto(vacio)).toContain('Reserva un vuelo para retener tus cupos por 24 horas.');
    const enlace = Array.from(vacio.querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Buscar vuelos'),
    );
    expect(enlace?.getAttribute('href')).toBe('/vuelos');
    expect(texto(el().querySelector('mat-button-toggle')!)).toContain('Reservas (0)');
    expect(tarjetas().length).toBe(0);
  });

  it('un error de carga muestra el mensaje y permite reintentar', async () => {
    await abrir(new HttpErrorResponse({ status: 0 }));
    expect(texto()).toContain('No hay conexión con el servidor.');
    listar.mockResolvedValue(pagina(doce(1, 1)));
    Array.from(el().querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent?.includes('Reintentar'))!
      .click();
    await asentar();
    expect(tarjetas().length).toBe(1);
  });
});
