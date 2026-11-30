import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, RouterLink } from '@angular/router';
import { By } from '@angular/platform-browser';
import { vi } from 'vitest';
import { Recomendaciones, VueloRecomendado } from '../../core/modelos/recomendacion';
import { RecomendacionesApiService } from '../../core/recomendaciones/recomendaciones-api.service';
import { PaginaRecomendaciones } from './recomendaciones';

function vuelo(codigo: number, parcial: Partial<VueloRecomendado> = {}): VueloRecomendado {
  return {
    codigo,
    tipo: 'NACIONAL',
    origen: 'Pereira',
    destino: 'Cartagena',
    salida: {
      instante: '2026-12-12T13:15:00.000Z',
      fecha: '12/12/2026',
      hora: '08:15',
      ciudad: 'Pereira',
      zona: 'UTC-5',
    },
    claseDesde: 'ECONOMICA',
    costoDesde: 285000,
    promocion: null,
    precioDesde: 285000,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
    ...parcial,
  };
}

const seis = [1, 2, 3, 4, 5, 6].map((n) => vuelo(1000 + n));

describe('PaginaRecomendaciones', () => {
  let fixture: ComponentFixture<PaginaRecomendaciones>;
  const abrir = vi.fn();
  const actualizar = vi.fn();
  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  async function crear(respuesta: Recomendaciones | Error, estado: unknown = null) {
    abrir.mockReset();
    actualizar.mockReset();
    if (respuesta instanceof Error) {
      abrir.mockRejectedValue(new HttpErrorResponse({ status: 500 }));
    } else {
      abrir.mockResolvedValue(respuesta);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: Location, useValue: { getState: () => estado } },
        { provide: RecomendacionesApiService, useValue: { abrir, actualizar } },
      ],
    });
    fixture = TestBed.createComponent(PaginaRecomendaciones);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const botonActualizar = () =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      (b.textContent ?? '').includes('Actualizar'),
    ) as HTMLButtonElement;

  it('al abrir pide la apertura una vez y muestra las 6 tarjetas, sin motivo', async () => {
    await crear({ estado: 'CON_VUELOS', vuelos: seis, nueva: true });
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(el().querySelector('h1')?.textContent).toContain('Recomendaciones');
    expect(texto()).toContain('Vuelos que podrían interesarte según tu actividad en Aerolink.');
    expect(el().querySelectorAll('app-tarjeta-recomendacion').length).toBe(6);
    expect(texto()).toContain('Vuelo 1001');
    expect(texto().toLowerCase()).not.toContain('motivo');
    expect(texto()).not.toContain('No hay vuelos nuevos');
  });

  describe('«Volver»', () => {
    const miga = () => el().querySelector<HTMLAnchorElement>('a.miga');

    it('es lo primero del contenido, antes del título, y su texto es «Volver»', async () => {
      await crear({ estado: 'CON_VUELOS', vuelos: seis, nueva: true });
      const primero = el().querySelector('section > *');
      expect(primero).toBe(miga());
      expect(miga()?.textContent?.replace(/\s+/g, ' ').trim()).toContain('Volver');
      expect(miga()?.textContent).not.toContain('Volver a');
    });

    it.each(['/', '/vuelos', '/vuelos?origen=c-1&pagina=2', '/vuelos?ida=5&rPagina=2'])(
      'con el origen %s lleva a esa URL',
      async (url) => {
        await crear({ estado: 'CON_VUELOS', vuelos: seis, nueva: true }, { volverA: url });
        expect(miga()?.getAttribute('href')).toBe(url);
      },
    );

    it.each([null, {}, { volverA: 'https://ejemplo.com' }, { volverA: '/billetera' }])(
      'sin origen válido (%j) lleva al inicio',
      async (estado) => {
        await crear({ estado: 'CON_VUELOS', vuelos: seis, nueva: true }, estado);
        expect(miga()?.getAttribute('href')).toBe('/');
      },
    );

    it('también está en los estados vacíos y de error', async () => {
      await crear({ estado: 'SIN_HISTORIAL', vuelos: [], nueva: false }, { volverA: '/vuelos' });
      expect(miga()?.getAttribute('href')).toBe('/vuelos');
    });

    it('las tarjetas llevan a la ficha con esta página y su origen en el estado', async () => {
      await crear(
        { estado: 'CON_VUELOS', vuelos: seis, nueva: true },
        { volverA: '/vuelos?origen=c-1&pagina=2' },
      );
      const enlace = fixture.debugElement.query(By.css('a.tarjeta__ver'));
      expect(enlace.injector.get(RouterLink).state).toEqual({
        volverA: '/recomendaciones',
        origenRecomendaciones: '/vuelos?origen=c-1&pagina=2',
      });
    });
  });

  it('las tarjetas llevan a la ficha con el origen de esta página', async () => {
    await crear({ estado: 'CON_VUELOS', vuelos: seis, nueva: true });
    const enlace = el().querySelector('a.tarjeta__ver') as HTMLAnchorElement;
    expect(enlace.getAttribute('href')).toBe('/vuelos/1001');
  });

  it('SIN_HISTORIAL: texto y «Buscar vuelos», sin tarjetas', async () => {
    await crear({ estado: 'SIN_HISTORIAL', vuelos: [], nueva: false });
    expect(texto()).toContain('Todavía no hay recomendaciones');
    expect(texto()).toContain(
      'Aún no tenemos suficiente actividad para recomendarte vuelos; busca vuelos y vuelve',
    );
    expect(el().querySelectorAll('app-tarjeta-recomendacion').length).toBe(0);
    const buscar = Array.from(el().querySelectorAll('a')).find((a) =>
      (a.textContent ?? '').includes('Buscar vuelos'),
    );
    expect(buscar?.getAttribute('href')).toBe('/vuelos');
  });

  it('SIN_VUELOS: «Sin recomendaciones por ahora» con «Actualizar» y «Buscar vuelos»', async () => {
    await crear({ estado: 'SIN_VUELOS', vuelos: [], nueva: false });
    expect(texto()).toContain('Sin recomendaciones por ahora');
    expect(el().querySelectorAll('app-tarjeta-recomendacion').length).toBe(0);
    expect(el().querySelector('.vacio__acciones button')?.textContent).toContain('Actualizar');
    expect(el().querySelector('.vacio__acciones a')?.textContent).toContain('Buscar vuelos');
  });

  it('muestra la barra de carga mientras espera', async () => {
    abrir.mockReset();
    abrir.mockReturnValue(new Promise(() => undefined));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: RecomendacionesApiService, useValue: { abrir, actualizar } },
      ],
    });
    fixture = TestBed.createComponent(PaginaRecomendaciones);
    fixture.detectChanges();
    expect(el().querySelector('.progreso mat-progress-bar')).not.toBeNull();
  });

  it('error de red: aviso de error y «Reintentar» vuelve a pedir', async () => {
    await crear(new Error('x'));
    expect(el().querySelector('app-aviso[role="alert"]')).not.toBeNull();
    abrir.mockResolvedValue({ estado: 'CON_VUELOS', vuelos: seis, nueva: true });
    const reintentar = Array.from(el().querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reintentar',
    ) as HTMLButtonElement;
    reintentar.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(abrir).toHaveBeenCalledTimes(2);
    expect(el().querySelectorAll('app-tarjeta-recomendacion').length).toBe(6);
    expect(el().querySelector('app-aviso[role="alert"]')).toBeNull();
  });

  it('«Actualizar» con vuelos nuevos reemplaza la lista y no avisa nada', async () => {
    await crear({ estado: 'CON_VUELOS', vuelos: seis.slice(0, 2), nueva: false });
    actualizar.mockResolvedValue({ estado: 'CON_VUELOS', vuelos: seis, nueva: true });
    botonActualizar().click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(actualizar).toHaveBeenCalledTimes(1);
    expect(el().querySelectorAll('app-tarjeta-recomendacion').length).toBe(6);
    expect(texto()).not.toContain('No hay vuelos nuevos para recomendarte');
  });

  it('«Actualizar» sin nada nuevo conserva la lista y dice «No hay vuelos nuevos para recomendarte»', async () => {
    await crear({ estado: 'CON_VUELOS', vuelos: seis.slice(0, 3), nueva: false });
    actualizar.mockResolvedValue({ estado: 'CON_VUELOS', vuelos: seis.slice(0, 3), nueva: false });
    botonActualizar().click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelectorAll('app-tarjeta-recomendacion').length).toBe(3);
    const aviso = el().querySelector('app-aviso.novedad');
    expect(aviso?.getAttribute('role')).toBe('status');
    expect(aviso?.textContent).toContain('No hay vuelos nuevos para recomendarte');
  });

  it('mientras actualiza, el botón queda enfocable pero inactivo y no repite la petición', async () => {
    await crear({ estado: 'CON_VUELOS', vuelos: seis, nueva: false });
    let resolver: (r: Recomendaciones) => void = () => undefined;
    actualizar.mockReturnValue(new Promise<Recomendaciones>((r) => (resolver = r)));
    botonActualizar().click();
    fixture.detectChanges();
    const boton = el().querySelector('.cabecera__accion') as HTMLButtonElement;
    expect(boton.getAttribute('aria-disabled')).toBe('true');
    expect(boton.hasAttribute('disabled')).toBe(false);
    expect(boton.textContent).toContain('Actualizando');
    boton.click();
    expect(actualizar).toHaveBeenCalledTimes(1);
    resolver({ estado: 'CON_VUELOS', vuelos: seis, nueva: true });
    await fixture.whenStable();
  });

  it('un error al actualizar conserva la lista y «Reintentar» repite la actualización', async () => {
    await crear({ estado: 'CON_VUELOS', vuelos: seis, nueva: false });
    actualizar.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));
    botonActualizar().click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelector('app-aviso[role="alert"]')).not.toBeNull();
    expect(el().querySelectorAll('app-tarjeta-recomendacion').length).toBe(6);
    actualizar.mockResolvedValue({ estado: 'CON_VUELOS', vuelos: seis, nueva: true });
    const reintentar = Array.from(el().querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reintentar',
    ) as HTMLButtonElement;
    reintentar.click();
    await fixture.whenStable();
    expect(actualizar).toHaveBeenCalledTimes(2);
    expect(abrir).toHaveBeenCalledTimes(1);
  });
});
