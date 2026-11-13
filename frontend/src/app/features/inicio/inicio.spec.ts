import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, RouterLink } from '@angular/router';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';
import { vi } from 'vitest';
import { Ciudad, VueloDestacado } from '../../core/modelos/vuelo';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';
import { Inicio } from './inicio';

const salida = (fecha: string, hora: string, zona = 'UTC-5') => ({
  instante: '2026-11-21T04:45:00.000Z',
  fecha,
  hora,
  ciudad: 'Medellín',
  zona,
});

function vuelo(parcial: Partial<VueloDestacado> & Pick<VueloDestacado, 'codigo'>): VueloDestacado {
  return {
    tipo: 'NACIONAL',
    origen: 'Medellín',
    destino: 'Bogotá',
    salida: salida('21/11/2026', '13:00'),
    costoEconomica: 205000,
    promocion: null,
    precioEconomica: 205000,
    agotado: false,
    imagenUrl: 'http://localhost:3000/recursos/vuelo-por-defecto.svg',
    ...parcial,
  };
}

const ciudades: Ciudad[] = [
  {
    id: 'c-med',
    nombre: 'Medellín',
    codigoPais: 'CO',
    zonaHoraria: 'America/Bogota',
    habilitadaInternacional: true,
  },
  {
    id: 'c-bog',
    nombre: 'Bogotá',
    codigoPais: 'CO',
    zonaHoraria: 'America/Bogota',
    habilitadaInternacional: true,
  },
];

describe('Inicio', () => {
  let fixture: ComponentFixture<Inicio>;
  const destacados = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  async function crear(respuesta: VueloDestacado[] | Error) {
    destacados.mockReset();
    if (respuesta instanceof Error) {
      destacados.mockRejectedValue(new HttpErrorResponse({ status: 500 }));
    } else {
      destacados.mockResolvedValue(respuesta);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: VuelosApiService,
          useValue: { destacados, ciudades: () => Promise.resolve(ciudades) },
        },
      ],
    });
    fixture = TestBed.createComponent(Inicio);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('tiene un único h1, el buscador y los enlaces a «Ver todos los vuelos» y a noticias', async () => {
    await crear([]);
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(el().querySelector('h1')?.textContent).toContain('Encuentra tu próximo vuelo');
    expect(texto()).toContain('Fecha desde');
    const hrefs = Array.from(el().querySelectorAll('a.enlace-flecha')).map((a) =>
      a.getAttribute('href'),
    );
    expect(hrefs).toEqual(['/vuelos', '/noticias']);
  });

  it('muestra cada vuelo con código, tipo, ruta, fecha con hora y zona, y el precio «desde»', async () => {
    await crear([
      vuelo({ codigo: 1029 }),
      vuelo({
        codigo: 1024,
        tipo: 'INTERNACIONAL',
        origen: 'Cartagena',
        destino: 'Miami',
        costoEconomica: 1150000,
        precioEconomica: 1150000,
        salida: salida('24/11/2026', '08:05'),
      }),
    ]);
    const tarjetas = Array.from(el().querySelectorAll('li.tarjeta'));
    expect(tarjetas.length).toBe(2);
    const primera = tarjetas[0].textContent?.replace(/\s+/g, ' ') ?? '';
    expect(primera).toContain('Vuelo 1029');
    expect(primera).toContain('Nacional');
    expect(primera).toContain('Medellín → Bogotá');
    expect(primera).toContain('21/11/2026 · 13:00 · UTC-5');
    expect(primera).toContain('Desde$ 205.000');
    expect(tarjetas[1].textContent).toContain('Internacional');
    expect(tarjetas[1].textContent).toContain('$ 1.150.000');
    expect(tarjetas[0].querySelector('a')?.getAttribute('href')).toBe('/vuelos/1029');
  });

  it('U14: el enlace de cada vuelo destacado pasa el inicio como origen', async () => {
    await crear([vuelo({ codigo: 1029 }), vuelo({ codigo: 1030 })]);
    const enlaces = fixture.debugElement.queryAll(By.css('a.tarjeta__enlace'));
    expect(enlaces.length).toBe(2);
    for (const e of enlaces) {
      expect(e.injector.get(RouterLink).state).toEqual({ volverA: '/' });
    }
  });

  it('con promoción muestra el costo base tachado, el porcentaje y el precio final (C2)', async () => {
    await crear([
      vuelo({ codigo: 1011, costoEconomica: 210000, promocion: 25, precioEconomica: 157500 }),
      vuelo({ codigo: 1012 }),
    ]);
    const tarjetas = Array.from(el().querySelectorAll('li.tarjeta'));
    expect(tarjetas[0].querySelector('s')?.textContent).toContain('$ 210.000');
    expect(tarjetas[0].querySelector('.promo')?.textContent).toContain('-25 %');
    expect(tarjetas[0].querySelector('.tarjeta__precio strong')?.textContent).toContain(
      '$ 157.500',
    );
    expect(tarjetas[0].querySelector('.solo-lectores + .visual')).not.toBeNull();
    expect(tarjetas[1].querySelector('s')).toBeNull();
    expect(tarjetas[1].querySelector('.promo')).toBeNull();
  });

  it('un vuelo agotado muestra «Agotado» con icono y no el precio', async () => {
    await crear([vuelo({ codigo: 1023, agotado: true })]);
    const tarjeta = el().querySelector('li.tarjeta')!;
    expect(tarjeta.querySelector('.agotado')?.textContent).toContain('Agotado');
    expect(tarjeta.querySelector('.agotado mat-icon')).not.toBeNull();
    expect(tarjeta.textContent).not.toContain('$');
  });

  it('usa la URL de imagen de la API, que puede ser la ilustración por defecto', async () => {
    await crear([vuelo({ codigo: 1 })]);
    expect(el().querySelector('li.tarjeta img')?.getAttribute('src')).toContain(
      'vuelo-por-defecto.svg',
    );
  });

  it('sin vuelos muestra un estado vacío', async () => {
    await crear([]);
    expect(el().querySelector('.vacio')?.textContent).toContain('Aún no hay vuelos programados');
    expect(el().querySelector('li.tarjeta')).toBeNull();
  });

  it('si falla la carga, muestra el error y permite reintentar', async () => {
    await crear(new Error('x'));
    expect(el().querySelector('.carga-error [role="alert"]')).not.toBeNull();
    destacados.mockResolvedValue([vuelo({ codigo: 5 })]);
    el().querySelector<HTMLButtonElement>('.carga-error button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelectorAll('li.tarjeta').length).toBe(1);
  });

  it('el selector de pasajeros va de 1 a 5', async () => {
    await crear([]);
    const quitar = el().querySelector<HTMLButtonElement>(
      'button[aria-label="Quitar un pasajero"]',
    )!;
    const agregar = el().querySelector<HTMLButtonElement>(
      'button[aria-label="Agregar un pasajero"]',
    )!;
    expect(quitar.disabled).toBe(true);
    for (let i = 0; i < 6; i++) {
      agregar.click();
      fixture.detectChanges();
    }
    expect(el().querySelector('output')?.textContent).toBe('5');
    expect(agregar.disabled).toBe(true);
  });

  it('«Buscar vuelos» navega a /vuelos con los parámetros del buscador', async () => {
    await crear([]);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const componente = fixture.componentInstance as unknown as {
      formulario: { patchValue(v: object): void };
      origen: { set(v: string): void };
      destino: { set(v: string): void };
    };
    componente.origen.set('c-med');
    componente.destino.set('c-bog');
    componente.formulario.patchValue({ fecha: new Date(2026, 10, 20) });
    el().querySelector<HTMLButtonElement>('button.buscador__accion')?.click();
    expect(navegar).toHaveBeenCalledWith(['/vuelos'], {
      queryParams: {
        origen: 'c-med',
        destino: 'c-bog',
        fechaDesde: '2026-11-20',
        fechaHasta: '2026-11-20',
        pasajeros: '1',
      },
    });
  });

  it('B5.1: con «Cualquier origen» y «Cualquier destino» no envía origen ni destino', async () => {
    await crear([]);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const selectores =
      await TestbedHarnessEnvironment.loader(fixture).getAllHarnesses(MatSelectHarness);
    await selectores[0].clickOptions({ text: 'Medellín' });
    await selectores[1].clickOptions({ text: 'Bogotá' });
    await selectores[0].clickOptions({ text: 'Cualquier origen' });
    await selectores[1].clickOptions({ text: 'Cualquier destino' });
    el().querySelector<HTMLButtonElement>('button.buscador__accion')?.click();
    expect(navegar).toHaveBeenCalledWith(['/vuelos'], { queryParams: { pasajeros: '1' } });
  });

  it('B5.4: sin fecha no envía fechas y con 2 pasajeros los envía', async () => {
    await crear([]);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    el().querySelector<HTMLButtonElement>('button[aria-label="Agregar un pasajero"]')?.click();
    el().querySelector<HTMLButtonElement>('button.buscador__accion')?.click();
    expect(navegar).toHaveBeenCalledWith(['/vuelos'], { queryParams: { pasajeros: '2' } });
  });

  it('carga las ciudades del catálogo en el buscador', async () => {
    await crear([]);
    const componente = fixture.componentInstance as unknown as { ciudades(): Ciudad[] };
    expect(componente.ciudades().map((c) => c.nombre)).toEqual(['Medellín', 'Bogotá']);
  });
});
