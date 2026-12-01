import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter, RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { FichaVuelo as Ficha, HoraVuelo } from '../../core/modelos/vuelo';
import { TipoUsuario } from '../../core/modelos/usuario';
import { SesionService } from '../../core/sesion/sesion.service';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';
import { FichaVuelo } from './ficha-vuelo';

const hora = (fecha: string, h: string, ciudad: string, zona = 'UTC-5'): HoraVuelo => ({
  instante: '2026-11-05T11:50:00.000Z',
  fecha,
  hora: h,
  ciudad,
  zona,
});

const programado: Ficha = {
  codigo: 1009,
  estado: 'PROGRAMADO',
  tipo: 'INTERNACIONAL',
  origen: 'Bogotá',
  destino: 'Miami',
  salida: hora('05/11/2026', '06:50', 'Bogotá'),
  llegada: hora('05/11/2026', '10:25', 'Miami'),
  duracionMinutos: 215,
  imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
  visible: true,
  agotado: false,
  promocion: null,
  clases: {
    ECONOMICA: { costo: 1290000, precio: 1290000, cupos: 140 },
    PRIMERA: { costo: 3100000, precio: 3100000, cupos: 38 },
  },
};

describe('FichaVuelo', () => {
  let fixture: ComponentFixture<FichaVuelo>;
  const ficha = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  async function abrir(
    respuesta: Ficha | HttpErrorResponse,
    estado: unknown = null,
    rol: TipoUsuario | null = null,
  ) {
    ficha.mockReset();
    if (respuesta instanceof HttpErrorResponse) {
      ficha.mockRejectedValue(respuesta);
    } else {
      ficha.mockResolvedValue(respuesta);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: VuelosApiService, useValue: { ficha } },
        { provide: Location, useValue: { getState: () => estado } },
        { provide: SesionService, useValue: { rol: signal(rol) } },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ codigo: '1009' })) },
        },
      ],
    });
    fixture = TestBed.createComponent(FichaVuelo);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('PROGRAMADO: estado, tipo, ruta, salida y llegada con zona, duración, precios y cupos', async () => {
    await abrir(programado);
    expect(ficha).toHaveBeenCalledWith('1009');
    expect(el().querySelector('h1')?.textContent).toContain('Vuelo 1009');
    expect(texto()).toContain('PROGRAMADO');
    expect(texto()).toContain('Bogotá → Miami');
    expect(texto()).toContain('05/11/2026 · 06:50');
    expect(texto()).toContain('Bogotá, UTC-5');
    expect(texto()).toContain('Miami, UTC-5');
    expect(texto()).toContain('3 h 35 min');
    expect(texto()).toContain('Clases y precios');
    expect(texto()).toContain('140 cupos');
    expect(texto()).toContain('$1.290.000');
    expect(texto()).toContain('$3.100.000');
    expect(texto()).not.toContain('Reservar y comprar llegan');
    expect(el().querySelector('a.ficha__regreso')).toBeNull();
    expect(texto()).not.toContain('Buscar regreso');
    expect(el().querySelector('button[type="submit"]')).toBeNull();
  });

  it('con promoción muestra por clase el costo base tachado, el porcentaje y el precio final', async () => {
    await abrir({
      ...programado,
      promocion: 10,
      clases: {
        ECONOMICA: { costo: 1290000, precio: 1161000, cupos: 140 },
        PRIMERA: { costo: 3100000, precio: 2790000, cupos: 38 },
      },
    });
    const filas = Array.from(el().querySelectorAll('tbody tr'));
    expect(filas[0].querySelector('s')?.textContent).toContain('$1.290.000');
    expect(filas[0].querySelector('strong')?.textContent).toContain('$1.161.000');
    expect(filas[1].querySelector('s')?.textContent).toContain('$3.100.000');
    expect(filas[1].querySelector('strong')?.textContent).toContain('$2.790.000');
    expect(filas[0].querySelector('.promo')?.textContent).toContain('-10 %');
  });

  it('sin promoción solo muestra el costo base, sin tachado', async () => {
    await abrir(programado);
    expect(el().querySelector('tbody s')).toBeNull();
    expect(el().querySelector('tbody .promo')).toBeNull();
  });

  it('agotado: aviso y «Agotado» en cada clase, sin acción de compra', async () => {
    await abrir({
      ...programado,
      agotado: true,
      clases: {
        ECONOMICA: { costo: 240000, precio: 240000, cupos: 0 },
        PRIMERA: { costo: 520000, precio: 520000, cupos: 0 },
      },
    });
    expect(texto()).toContain('Este vuelo está agotado: no quedan cupos en ninguna clase.');
    expect(el().querySelectorAll('td .agotado').length).toBe(2);
    expect(el().querySelector('td .agotado mat-icon')).not.toBeNull();
  });

  it('una sola clase en 0 muestra «0 cupos» y la otra conserva sus cupos', async () => {
    await abrir({
      ...programado,
      clases: {
        ECONOMICA: { costo: 1, precio: 1, cupos: 5 },
        PRIMERA: { costo: 2, precio: 2, cupos: 0 },
      },
    });
    expect(el().querySelectorAll('td .agotado').length).toBe(0);
    expect(el().querySelector('.sin-cupos')?.textContent).toBe('0 cupos');
    expect(texto()).toContain('5 cupos');
  });

  it('CANCELADO: aviso de Error, «No disponible» en cupos, ningún precio ni acción', async () => {
    await abrir({ ...programado, estado: 'CANCELADO', clases: null, visible: false });
    expect(texto()).toContain('Este vuelo fue cancelado.');
    expect(el().querySelector('app-aviso.aviso--error')).not.toBeNull();
    expect(texto()).toContain('CANCELADO');
    expect(el().querySelectorAll('td.tenue').length).toBe(2);
    expect(texto()).toContain('Clases');
    expect(texto()).not.toContain('Clases y precios');
    expect(texto()).not.toContain('Precio por pasajero');
    expect(texto()).not.toContain('$');
    expect(el().querySelector('a.ficha__regreso')).toBeNull();
  });

  it('REALIZADO: aviso de Información, solo consulta y sin precios', async () => {
    await abrir({ ...programado, estado: 'REALIZADO', clases: null, visible: false });
    expect(texto()).toContain('Este vuelo ya se realizó.');
    expect(el().querySelector('app-aviso.aviso--informacion')).not.toBeNull();
    expect(texto()).toContain('No disponible');
    expect(texto()).not.toContain('$');
    expect(el().querySelector('a.ficha__regreso')).toBeNull();
  });

  it('PROGRAMADO dentro del cierre: aviso de Información y sin acción de compra', async () => {
    await abrir({ ...programado, visible: false });
    expect(texto()).toContain('Este vuelo sale muy pronto.');
    expect(texto()).not.toContain('Reservar y comprar llegan');
    expect(el().querySelector('a.ficha__regreso')).toBeNull();
  });

  it('código inexistente: «No encontramos ese vuelo» con enlace al inicio', async () => {
    await abrir(new HttpErrorResponse({ status: 404 }));
    expect(el().querySelector('h1')?.textContent).toContain('No encontramos ese vuelo');
    expect(el().querySelector('.vacio a')?.getAttribute('href')).toBe('/');
  });

  it('otro error: muestra el aviso y permite reintentar', async () => {
    await abrir(new HttpErrorResponse({ status: 500 }));
    expect(el().querySelector('.carga-error [role="alert"]')).not.toBeNull();
    ficha.mockResolvedValue(programado);
    el().querySelector<HTMLButtonElement>('.carga-error button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelector('h1')?.textContent).toContain('Vuelo 1009');
  });

  describe('«Elegir vuelo»', () => {
    const boton = () => el().querySelector<HTMLAnchorElement>('.ficha__accion a');

    it.each([
      ['visitante', null],
      ['cliente', 'CLIENTE' as TipoUsuario],
    ])('visible para %s, hacia la búsqueda con este vuelo como ida', async (_nombre, rol) => {
      await abrir(programado, null, rol);
      expect(boton()?.getAttribute('href')).toBe('/vuelos?ida=1009');
      expect(boton()?.textContent).toContain('Elegir vuelo');
      expect(boton()?.classList).toContain('mat-mdc-unelevated-button');
    });

    it('tiene el mismo nombre accesible que en la búsqueda, con el código', async () => {
      await abrir(programado);
      expect(boton()?.getAttribute('aria-label')).toBe('Elegir vuelo: vuelo 1009');
    });

    it('va al final del contenido, después de la tabla de clases', async () => {
      await abrir(programado);
      const tabla = el().querySelector('.clases')!;
      expect(
        tabla.compareDocumentPosition(boton()!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it.each(['ADMINISTRADOR', 'ROOT'] as TipoUsuario[])('oculto para %s', async (rol) => {
      await abrir(programado, null, rol);
      expect(boton()).toBeNull();
    });

    it.each([
      ['CANCELADO', { estado: 'CANCELADO', clases: null, visible: false }],
      ['REALIZADO', { estado: 'REALIZADO', clases: null, visible: false }],
      ['dentro del cierre de ventas', { visible: false }],
      ['agotado', { agotado: true }],
    ] as [string, Partial<Ficha>][])('oculto con el vuelo %s', async (_nombre, cambio) => {
      await abrir({ ...programado, ...cambio });
      expect(boton()).toBeNull();
    });

    it('oculto en «No encontramos ese vuelo» y en el error de carga', async () => {
      await abrir(new HttpErrorResponse({ status: 404 }));
      expect(boton()).toBeNull();
      TestBed.resetTestingModule();
      await abrir(new HttpErrorResponse({ status: 500 }));
      expect(boton()).toBeNull();
    });
  });

  describe('sin «Buscar regreso» en ningún estado', () => {
    const regreso = () => el().querySelector('a.ficha__regreso');
    const miga = () => el().querySelector<HTMLAnchorElement>('a.miga');
    const estados = [
      '/vuelos',
      '/vuelos?clase=PRIMERA',
      '/vuelos?origen=c-1&fechaDesde=2026-12-01&fechaHasta=2026-12-10&orden=PRECIO_ASC&pagina=2',
      '/vuelos?clase=PRIMERA&ida=101',
      '/vuelos?clase=PRIMERA&ida=101&rClase=ECONOMICA&soloIda=1',
      '/vuelos?ida=101&vuelta=202',
      '/vuelos?viaje=SOLO_IDA&origen=c-1&destino=c-2&fechaIda=2026-12-01',
      '/vuelos?viaje=SOLO_IDA&origen=c-1&destino=c-2&fechaIda=2026-12-01&ida=101',
      '/vuelos?viaje=IDA_Y_VUELTA&fechaIda=2026-12-01&fechaRegreso=2026-12-05',
      '/vuelos?viaje=IDA_Y_VUELTA&fechaIda=2026-12-01&fechaRegreso=2026-12-05&ida=101&vuelta=202',
    ];

    it.each(estados)('desde %s no se muestra y volver regresa al mismo estado', async (url) => {
      await abrir(programado, { volverA: url }, 'CLIENTE');
      expect(regreso()).toBeNull();
      expect(texto()).not.toContain('Buscar regreso');
      expect(miga()?.textContent).toContain('Volver a la búsqueda');
      expect(miga()?.getAttribute('href')).toBe(url);
    });

    it('entrando directo tampoco se muestra', async () => {
      await abrir(programado, null);
      expect(regreso()).toBeNull();
      expect(texto()).not.toContain('Buscar regreso');
    });
  });

  describe('«Volver a recomendaciones»', () => {
    const estadoDeLaMiga = () =>
      fixture.debugElement.query(By.css('a.miga')).injector.get(RouterLink).state;

    it.each(['/', '/vuelos?origen=c-1&pagina=2'])(
      'el enlace lleva el origen de las recomendaciones (%s) en su estado',
      async (origen) => {
        await abrir(
          programado,
          { volverA: '/recomendaciones', origenRecomendaciones: origen },
          'CLIENTE',
        );
        expect(el().querySelector('a.miga')?.getAttribute('href')).toBe('/recomendaciones');
        expect(estadoDeLaMiga()).toEqual({ volverA: origen });
      },
    );

    it('desde otra pantalla el enlace no lleva estado', async () => {
      await abrir(programado, { volverA: '/noticias', origenRecomendaciones: '/' });
      expect(estadoDeLaMiga()).toBeUndefined();
    });

    it('entrando directo tampoco lleva estado', async () => {
      await abrir(programado, null);
      expect(estadoDeLaMiga()).toBeUndefined();
    });
  });

  describe('enlace de volver', () => {
    const miga = () => el().querySelector<HTMLAnchorElement>('a.miga');

    it('desde noticias dice «Volver a noticias» y conserva la página', async () => {
      await abrir(programado, { volverA: '/noticias?pagina=2' });
      expect(miga()?.textContent).toContain('Volver a noticias');
      expect(miga()?.getAttribute('href')).toBe('/noticias?pagina=2');
    });

    it('desde la búsqueda conserva criterios, orden y página', async () => {
      const url = '/vuelos?origen=c-1&fechaDesde=2026-12-01&orden=PRECIO_ASC&pagina=2';
      await abrir(programado, { volverA: url }, 'CLIENTE');
      expect(miga()?.textContent).toContain('Volver a la búsqueda');
      expect(miga()?.getAttribute('href')).toBe(url);
    });

    it('desde el inicio dice «Volver al inicio» y lleva a /', async () => {
      await abrir(programado, { volverA: '/' });
      expect(miga()?.textContent).toContain('Volver al inicio');
      expect(miga()?.getAttribute('href')).toBe('/');
    });

    it('desde la lista del administrador conserva filtros y página', async () => {
      const url = '/admin/vuelos?estado=PROGRAMADO&desde=2026-12-01&hasta=2026-12-31&pagina=3';
      await abrir(programado, { volverA: url }, 'ADMINISTRADOR');
      expect(miga()?.textContent).toContain('Volver a la lista de vuelos');
      expect(miga()?.getAttribute('href')).toBe(url);
    });

    it('entrada directa de visitante o cliente: «Volver al inicio»', async () => {
      await abrir(programado, null, null);
      expect(miga()?.textContent).toContain('Volver al inicio');
      expect(miga()?.getAttribute('href')).toBe('/');
    });

    it('entrada directa de administrador: lista de vuelos; root: inicio', async () => {
      await abrir(programado, null, 'ADMINISTRADOR');
      expect(miga()?.textContent).toContain('Volver a la lista de vuelos');
      expect(miga()?.getAttribute('href')).toBe('/admin/vuelos');
      TestBed.resetTestingModule();
      await abrir(programado, null, 'ROOT');
      expect(miga()?.textContent).toContain('Volver al inicio');
      expect(miga()?.getAttribute('href')).toBe('/');
    });

    it('«No encontramos ese vuelo» y el error conservan el origen', async () => {
      await abrir(new HttpErrorResponse({ status: 404 }), { volverA: '/noticias' });
      expect(el().querySelector('h1')?.textContent).toContain('No encontramos ese vuelo');
      expect(miga()?.textContent).toContain('Volver a noticias');
      TestBed.resetTestingModule();
      await abrir(new HttpErrorResponse({ status: 500 }), { volverA: '/noticias?pagina=3' });
      expect(miga()?.textContent).toContain('Volver a noticias');
      expect(miga()?.getAttribute('href')).toBe('/noticias?pagina=3');
    });

    it('una URL externa en el estado se ignora', async () => {
      await abrir(programado, { volverA: 'https://ejemplo.com/noticias' });
      expect(miga()?.textContent).toContain('Volver al inicio');
      expect(miga()?.getAttribute('href')).toBe('/');
    });
  });
});
