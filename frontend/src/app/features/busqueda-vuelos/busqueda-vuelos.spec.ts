import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, RouterLink } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { CRITERIOS_VACIOS, PaginaBusqueda, ResultadoBusqueda } from '../../core/modelos/busqueda';
import { Ciudad, FichaVuelo } from '../../core/modelos/vuelo';
import { TipoUsuario } from '../../core/modelos/usuario';
import { SesionService } from '../../core/sesion/sesion.service';
import { BusquedaApiService } from '../../core/vuelos/busqueda-api.service';
import { rangoFechasVuelo } from '../../core/vuelos/horizonte';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';
import { BusquedaVuelos } from './busqueda-vuelos';

/** Día relativo a hoy en Colombia: el calendario solo admite de hoy a hoy + 365. */
function dia(n: number): { iso: string; dmy: string } {
  const { min } = rangoFechasVuelo();
  const d = new Date(min.getFullYear(), min.getMonth(), min.getDate() + n);
  const dos = (x: number) => String(x).padStart(2, '0');
  return {
    iso: `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`,
    dmy: `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()}`,
  };
}
const F1 = dia(10);
const F2 = dia(11);
const F3 = dia(20);
const F4 = dia(25);
const F5 = dia(19);

const ID_BOG = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const ID_MED = '8a7b6c5d-4e3f-4a2b-8c1d-0e9f8a7b6c5d';

const CIUDADES: Ciudad[] = [
  {
    id: ID_BOG,
    nombre: 'Bogotá',
    codigoPais: 'CO',
    zonaHoraria: 'America/Bogota',
    habilitadaInternacional: true,
  },
  {
    id: ID_MED,
    nombre: 'Medellín',
    codigoPais: 'CO',
    zonaHoraria: 'America/Bogota',
    habilitadaInternacional: true,
  },
];

const hora = (fecha: string, h: string, ciudad: string) => ({
  instante: '2026-11-21T04:45:00.000Z',
  fecha,
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

function resultado(codigo: number): ResultadoBusqueda {
  return {
    codigo,
    tipo: 'NACIONAL',
    origen: 'Bogotá',
    destino: 'Medellín',
    salida: hora(F1.dmy, '14:20', 'Bogotá'),
    llegada: hora(F1.dmy, '15:10', 'Medellín'),
    duracionMinutos: 50,
    imagenUrl: 'http://localhost:3000/recursos/vuelo-por-defecto.svg',
    promocion: null,
    clases: {
      ECONOMICA: { costo: 185000, precio: 185000, cupos: 61 },
      PRIMERA: { costo: 410000, precio: 410000, cupos: 14 },
    },
  };
}

function pagina(codigos: number[], total = codigos.length, numero = 1): PaginaBusqueda {
  return { elementos: codigos.map(resultado), total, pagina: numero, tamano: 10 };
}

function ficha(parcial: Partial<FichaVuelo> = {}): FichaVuelo {
  return {
    codigo: 1005,
    estado: 'PROGRAMADO',
    tipo: 'NACIONAL',
    origen: 'Bogotá',
    destino: 'Medellín',
    salida: hora(F1.dmy, '14:20', 'Bogotá'),
    llegada: hora(F1.dmy, '15:10', 'Medellín'),
    duracionMinutos: 50,
    imagenUrl: '',
    visible: true,
    agotado: false,
    promocion: null,
    clases: null,
    ...parcial,
  };
}

const noEncontrado = () => new HttpErrorResponse({ status: 404 });

describe('BusquedaVuelos', () => {
  const buscar = vi.fn();
  const consultar = vi.fn();
  const fichaApi = vi.fn();
  const rol = signal<TipoUsuario | null>(null);
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ');
  const router = () => TestBed.inject(Router);
  const consulta = () => router().parseUrl(router().url).queryParams;

  /** Deja pasar las navegaciones y cargas encadenadas. */
  async function asentar(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  }

  async function abrir(url: string): Promise<void> {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, BusquedaVuelos);
    await asentar();
  }

  const caja = (etiqueta: string) =>
    Array.from(el().querySelectorAll('app-filtro-desplegable')).find((c) =>
      c.querySelector('.filtro__boton .filtro__texto')?.textContent?.trim().startsWith(etiqueta),
    )!;
  const panel = () => document.querySelector<HTMLElement>('.cdk-overlay-container .filtro__panel');

  async function aplicarEnCaja(etiqueta: string, campo: string, valor: string): Promise<void> {
    caja(etiqueta).querySelector<HTMLButtonElement>('.filtro__boton')!.click();
    await asentar();
    const entrada = panel()!.querySelector<HTMLInputElement>(campo)!;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    Array.from(panel()!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Aplicar')!
      .click();
    await asentar();
  }

  beforeEach(() => {
    buscar.mockReset();
    consultar.mockReset();
    consultar.mockResolvedValue(pagina([1008]));
    fichaApi.mockReset();
    buscar.mockResolvedValue(pagina([1008, 1011], 23));
    fichaApi.mockResolvedValue(ficha());
    rol.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'vuelos', component: BusquedaVuelos }]),
        { provide: BusquedaApiService, useValue: { buscar, consultar } },
        {
          provide: VuelosApiService,
          useValue: { ciudades: () => Promise.resolve(CIUDADES), ficha: fichaApi },
        },
        { provide: SesionService, useValue: { rol } },
      ],
    });
  });

  afterEach(() => {
    harness?.fixture.destroy();
  });

  describe('sin criterios (B2.1)', () => {
    it('muestra el aviso de compra, «Ida:», 1 pasajero y los próximos vuelos por salida', async () => {
      await abrir('/vuelos');
      expect(buscar).toHaveBeenCalledWith(CRITERIOS_VACIOS, 'SALIDA', 1);
      expect(texto()).toContain('Reservar y comprar llegan en la siguiente iteración.');
      expect(el().querySelectorAll('h1').length).toBe(1);
      expect(texto(el().querySelector('h1')!).trim()).toBe('flight Ida:');
      expect(el().querySelector('.pasajeros output')?.textContent).toBe('1');
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
      expect(texto(el().querySelector('.resultados__conteo')!)).toBe('Mostrando 1–10 de 23 vuelos');
      expect(texto()).toContain(
        'Las horas de salida están en la zona de la ciudad de origen y las de llegada, en la del destino.',
      );
    });

    it('con pocos resultados muestra «N vuelos encontrados»', async () => {
      buscar.mockResolvedValue(pagina([1, 2, 3, 4, 5, 6]));
      await abrir('/vuelos');
      expect(texto(el().querySelector('.resultados__conteo')!)).toBe('6 vuelos encontrados');
    });
  });

  describe('filtros (B2.4)', () => {
    it('«Aplicar» muestra el valor con «×», vuelve a la página 1 y lo refleja en la URL', async () => {
      await abrir('/vuelos?pagina=3');
      expect(buscar).toHaveBeenLastCalledWith(CRITERIOS_VACIOS, 'SALIDA', 3);
      await aplicarEnCaja('Precio', '#filtro-precio', '500000');
      expect(consulta()).toEqual({ precioMaximo: '500000' });
      expect(buscar).toHaveBeenLastCalledWith(
        { ...CRITERIOS_VACIOS, precioMaximo: 500000 },
        'SALIDA',
        1,
      );
      expect(texto(caja('Precio'))).toContain('Precio: hasta $ 500.000');
      expect(caja('Precio').querySelector('.filtro__quitar')).not.toBeNull();
    });

    it('«×» quita el filtro y busca otra vez', async () => {
      await abrir('/vuelos?precioMaximo=500000&clase=PRIMERA');
      expect(texto(caja('Clase'))).toContain('Clase: Primera');
      caja('Precio').querySelector<HTMLButtonElement>('.filtro__quitar')!.click();
      await asentar();
      expect(consulta()).toEqual({ clase: 'PRIMERA' });
      expect(caja('Precio').querySelector('.filtro__quitar')).toBeNull();
    });

    it('un valor inválido no se aplica y el panel muestra el error', async () => {
      await abrir('/vuelos');
      buscar.mockClear();
      await aplicarEnCaja('Duración', '#filtro-duracion', '25');
      expect(panel()?.querySelector('[role="alert"]')?.textContent).toContain('de 1 a 24');
      expect(buscar).not.toHaveBeenCalled();
      expect(consulta()).toEqual({});
    });

    it('la caja de hora valida que la final no sea anterior a la inicial', async () => {
      await abrir('/vuelos');
      caja('Hora').querySelector<HTMLButtonElement>('.filtro__boton')!.click();
      await asentar();
      for (const [id, valor] of [
        ['#filtro-hora-desde', '12:00'],
        ['#filtro-hora-hasta', '11:00'],
      ]) {
        const entrada = panel()!.querySelector<HTMLInputElement>(id)!;
        entrada.value = valor;
        entrada.dispatchEvent(new Event('input'));
      }
      Array.from(panel()!.querySelectorAll('button'))
        .find((b) => b.textContent?.trim() === 'Aplicar')!
        .click();
      await asentar();
      expect(panel()?.textContent).toContain('La hora final no puede ser anterior a la inicial.');
    });
  });

  describe('sin resultados y «Limpiar filtros» (B2.5)', () => {
    it('muestra el estado vacío y «Limpiar filtros» deja todo como al abrir', async () => {
      buscar.mockResolvedValue(pagina([]));
      await abrir('/vuelos?origen=' + ID_BOG + '&precioMaximo=1000&pasajeros=3&orden=PRECIO_ASC');
      expect(texto()).toContain('No encontramos vuelos con estos filtros');
      expect(texto(el().querySelector('.resultados__conteo')!)).toBe('0 vuelos encontrados');
      el().querySelector<HTMLButtonElement>('.vacio button')!.click();
      await asentar();
      expect(consulta()).toEqual({});
      expect(buscar).toHaveBeenLastCalledWith(CRITERIOS_VACIOS, 'SALIDA', 1);
      expect(el().querySelector('.pasajeros output')?.textContent).toBe('1');
      expect(caja('Precio').querySelector('.filtro__quitar')).toBeNull();
    });
  });

  describe('la URL manda (B2.6)', () => {
    it('el formulario y los resultados coinciden con los criterios de la URL', async () => {
      await abrir(
        `/vuelos?origen=${ID_BOG}&destino=${ID_MED}&fechaDesde=${F3.iso}&fechaHasta=${F4.iso}&pasajeros=2&clase=PRIMERA&tipo=NACIONAL&horaDesde=06:00&horaHasta=12:00&duracionMaxima=3&codigo=1009&precioMaximo=500000`,
      );
      expect(texto(el().querySelector('h1')!)).toContain('Ida: Bogotá a Medellín');
      expect(el().querySelector<HTMLInputElement>('#busqueda-fecha-desde')!.value).toBe(F3.dmy);
      expect(el().querySelector<HTMLInputElement>('#busqueda-fecha-hasta')!.value).toBe(F4.dmy);
      expect(el().querySelector('.pasajeros output')?.textContent).toBe('2');
      expect(texto(caja('Hora'))).toContain('Hora: 06:00–12:00');
      expect(texto(caja('Precio'))).toContain('Precio: hasta $ 500.000');
      expect(texto(caja('Clase'))).toContain('Clase: Primera');
      expect(texto(caja('Tipo'))).toContain('Tipo: Nacional');
      expect(texto(caja('Duración'))).toContain('Duración: hasta 3 h');
      expect(texto(caja('Código'))).toContain('Código: 1009');
      expect(buscar).toHaveBeenCalledWith(
        {
          origen: ID_BOG,
          destino: ID_MED,
          fechaDesde: F3.iso,
          fechaHasta: F4.iso,
          horaDesde: '06:00',
          horaHasta: '12:00',
          precioMaximo: 500000,
          clase: 'PRIMERA',
          tipo: 'NACIONAL',
          duracionMaxima: 3,
          pasajeros: 2,
          codigo: 1009,
        },
        'SALIDA',
        1,
      );
    });

    it('«Buscar vuelos» escribe la fila principal en la URL y vuelve a la página 1', async () => {
      await abrir(`/vuelos?pagina=2&origen=${ID_BOG}`);
      el().querySelector<HTMLButtonElement>('button[aria-label="Agregar un pasajero"]')!.click();
      harness.detectChanges();
      el().querySelector<HTMLButtonElement>('button.buscador__accion')!.click();
      await asentar();
      expect(consulta()).toEqual({ origen: ID_BOG, pasajeros: '2' });
    });

    it('una fecha final anterior a la inicial no se envía y muestra el error', async () => {
      await abrir(`/vuelos?fechaDesde=${F3.iso}`);
      buscar.mockClear();
      const hasta = el().querySelector<HTMLInputElement>('#busqueda-fecha-hasta')!;
      hasta.value = F5.dmy;
      hasta.dispatchEvent(new Event('input'));
      el().querySelector<HTMLButtonElement>('button.buscador__accion')!.click();
      await asentar();
      expect(buscar).not.toHaveBeenCalled();
      expect(texto()).toContain('La fecha final no puede ser anterior a la inicial.');
    });
  });

  describe('fechas por calendario (U13)', () => {
    const desde = () => el().querySelector<HTMLInputElement>('#busqueda-fecha-desde')!;
    const hasta = () => el().querySelector<HTMLInputElement>('#busqueda-fecha-hasta')!;
    const borrar = (c: string) =>
      el().querySelector<HTMLButtonElement>(`button[aria-label="Borrar la fecha ${c}"]`);

    it('A3.1: los campos de fecha son de solo lectura y Enter no envía el formulario', async () => {
      await abrir('/vuelos');
      buscar.mockClear();
      expect(desde().readOnly).toBe(true);
      expect(hasta().readOnly).toBe(true);
      // m8: un campo de solo lectura no sugiere que se pueda escribir.
      expect(desde().hasAttribute('placeholder')).toBe(false);
      expect(hasta().hasAttribute('placeholder')).toBe(false);
      desde().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await asentar();
      expect(buscar).not.toHaveBeenCalled();
    });

    it('A3.8: «Borrar la fecha» solo aparece con fecha y vacía solo esa fecha', async () => {
      await abrir(`/vuelos?clase=PRIMERA&fechaDesde=${F3.iso}&fechaHasta=${F4.iso}`);
      expect(borrar('desde')).not.toBeNull();
      borrar('desde')!.click();
      await asentar();
      expect(desde().value).toBe('');
      expect(hasta().value).toBe(F4.dmy);
      expect(borrar('desde')).toBeNull();
      expect(borrar('hasta')).not.toBeNull();
      el().querySelector<HTMLButtonElement>('button.buscador__accion')!.click();
      await asentar();
      expect(consulta()).toEqual({ clase: 'PRIMERA', fechaHasta: F4.iso });
    });

    it('una fecha fuera del rango no se envía y muestra el rango elegible', async () => {
      await abrir('/vuelos');
      buscar.mockClear();
      desde().value = '01/01/2000';
      desde().dispatchEvent(new Event('input'));
      el().querySelector<HTMLButtonElement>('button.buscador__accion')!.click();
      await asentar();
      expect(buscar).not.toHaveBeenCalled();
      expect(texto()).toContain('Elige una fecha entre hoy y el ');
      // m4: el error de rango lleva icono y texto (DESIGN.md §9).
      const error = el().querySelector('mat-error');
      expect(error?.querySelector('mat-icon')?.textContent?.trim()).toBe('error');
      expect(error?.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('m4: «La fecha final no puede ser anterior a la inicial» también lleva icono', async () => {
      await abrir(`/vuelos?fechaDesde=${F3.iso}`);
      hasta().value = F5.dmy;
      hasta().dispatchEvent(new Event('input'));
      el().querySelector<HTMLButtonElement>('button.buscador__accion')!.click();
      await asentar();
      const error = el().querySelector('mat-error');
      expect(error?.textContent).toContain('La fecha final no puede ser anterior a la inicial.');
      expect(error?.querySelector('mat-icon')?.textContent?.trim()).toBe('error');
    });

    it('A3.5: con un marcador viejo se muestra el error del backend y «Limpiar filtros» lo quita', async () => {
      buscar.mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 400,
          error: {
            codigo: 'VALIDACION',
            mensaje: 'Revisa los datos.',
            errores: [
              {
                campo: 'fechaDesde',
                mensaje: 'La fecha debe estar entre hoy y dentro de 365 días.',
              },
            ],
          },
        }),
      );
      await abrir('/vuelos?fechaDesde=2020-01-01');
      expect(el().querySelector('.carga-error [role="alert"]')?.textContent).toContain(
        'La fecha debe estar entre hoy y dentro de 365 días.',
      );
      expect(el().querySelector('.carga-error [role="alert"]')?.textContent).not.toContain(
        'Revisa los datos',
      );
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(0);
      Array.from(el().querySelectorAll('button'))
        .find((b) => b.textContent?.includes('Limpiar filtros'))!
        .click();
      await asentar();
      expect(consulta()).toEqual({});
      expect(desde().value).toBe('');
    });
  });

  describe('orden (B2.7)', () => {
    const botonPrecio = () => el().querySelectorAll<HTMLButtonElement>('.orden__boton')[1];
    const botonSalida = () => el().querySelectorAll<HTMLButtonElement>('.orden__boton')[0];

    it('Precio alterna ascendente y descendente, y Salida vuelve al orden por defecto', async () => {
      await abrir('/vuelos');
      expect(botonSalida().getAttribute('aria-pressed')).toBe('true');
      botonPrecio().click();
      await asentar();
      expect(consulta()).toEqual({ orden: 'PRECIO_ASC' });
      expect(botonPrecio().getAttribute('aria-label')).toContain('de menor a mayor');
      expect(botonPrecio().getAttribute('aria-pressed')).toBe('true');
      botonPrecio().click();
      await asentar();
      expect(consulta()).toEqual({ orden: 'PRECIO_DESC' });
      expect(botonPrecio().getAttribute('aria-label')).toContain('de mayor a menor');
      expect(buscar).toHaveBeenLastCalledWith(CRITERIOS_VACIOS, 'PRECIO_DESC', 1);
      botonSalida().click();
      await asentar();
      expect(consulta()).toEqual({});
      expect(botonSalida().getAttribute('aria-pressed')).toBe('true');
    });
  });

  describe('volver desde la ficha (U14)', () => {
    it('A1.2: cada «Ver detalle» pasa en el estado la URL con criterios, orden y página', async () => {
      await abrir(
        `/vuelos?origen=${ID_BOG}&destino=${ID_MED}&orden=PRECIO_ASC&pagina=2&clase=PRIMERA`,
      );
      const enlaces = harness.fixture.debugElement.queryAll(By.css('a.tarjeta__detalle'));
      expect(enlaces.length).toBe(2);
      for (const e of enlaces) {
        const { volverA } = e.injector.get(RouterLink).state as { volverA: string };
        const url = new URL(volverA, 'http://x');
        expect(url.pathname).toBe('/vuelos');
        expect(Object.fromEntries(url.searchParams)).toEqual({
          origen: ID_BOG,
          destino: ID_MED,
          orden: 'PRECIO_ASC',
          pagina: '2',
          clase: 'PRIMERA',
        });
      }
    });

    it('sin criterios el estado es /vuelos', async () => {
      await abrir('/vuelos');
      const e = harness.fixture.debugElement.query(By.css('a.tarjeta__detalle'));
      expect(e.injector.get(RouterLink).state).toEqual({ volverA: '/vuelos' });
    });
  });

  describe('ida y vuelta (013)', () => {
    it('con viaje=IDA_Y_VUELTA muestra el modo de ida y vuelta y no usa la búsqueda de solo ida', async () => {
      await abrir(`/vuelos?viaje=IDA_Y_VUELTA&fechaIda=${F1.iso}&fechaRegreso=${F2.iso}`);
      expect(el().querySelector('app-ida-y-vuelta')).not.toBeNull();
      expect(el().querySelector('form.buscador')).toBeNull();
      expect(buscar).not.toHaveBeenCalled();
      expect(consultar).toHaveBeenCalled();
      expect(fichaApi).not.toHaveBeenCalled();
    });

    it('sin ese parámetro sigue siendo la búsqueda de solo ida', async () => {
      await abrir('/vuelos');
      expect(el().querySelector('app-ida-y-vuelta')).toBeNull();
      expect(el().querySelector('form.buscador')).not.toBeNull();
      expect(consultar).not.toHaveBeenCalled();
    });
  });

  describe('paginación', () => {
    it('cambiar de página la escribe en la URL', async () => {
      buscar.mockResolvedValue(pagina([1, 2], 23));
      await abrir('/vuelos?clase=PRIMERA');
      const siguiente = Array.from(el().querySelectorAll('app-paginador-numerado button')).find(
        (b) => b.textContent?.includes('Siguiente'),
      ) as HTMLButtonElement;
      siguiente.click();
      await asentar();
      expect(consulta()).toEqual({ clase: 'PRIMERA', pagina: '2' });
    });
  });

  describe('carga y error de red', () => {
    it('muestra el error con «Reintentar», sin perder los criterios', async () => {
      buscar.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      await abrir('/vuelos?clase=PRIMERA');
      expect(el().querySelector('.carga-error [role="alert"]')?.textContent).toContain(
        'No hay conexión con el servidor.',
      );
      expect(texto(caja('Clase'))).toContain('Clase: Primera');
      el().querySelector<HTMLButtonElement>('.carga-error button')!.click();
      await asentar();
      expect(el().querySelector('.carga-error')).toBeNull();
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
    });
  });

  describe('avisos por rol (B4.5)', () => {
    it('visitante: aviso de compra y sin nota de búsquedas guardadas', async () => {
      await abrir('/vuelos');
      expect(texto()).toContain('Reservar y comprar llegan');
      expect(texto()).not.toContain('tus búsquedas se guardan');
      expect(texto()).not.toContain('Estás consultando como');
    });

    it('cliente: aviso de compra y nota de búsquedas guardadas', async () => {
      rol.set('CLIENTE');
      await abrir('/vuelos');
      expect(texto()).toContain('Reservar y comprar llegan');
      expect(texto()).toContain('Como cliente con sesión, tus búsquedas se guardan.');
    });

    it('administrador: aviso de solo consulta, sin aviso de compra ni nota', async () => {
      rol.set('ADMINISTRADOR');
      await abrir('/vuelos');
      expect(texto()).toContain('Estás consultando como administrador');
      expect(texto()).toContain('sin acciones de compra ni guardado de búsquedas');
      expect(texto()).not.toContain('Reservar y comprar llegan');
      expect(texto()).not.toContain('tus búsquedas se guardan');
      expect(el().querySelector('app-tarjeta-resultado a.tarjeta__detalle')).not.toBeNull();
      expect(el().querySelector('app-tarjeta-resultado button.tarjeta__regreso')).not.toBeNull();
    });

    it('root ve el mismo aviso de solo consulta', async () => {
      rol.set('ROOT');
      await abrir('/vuelos');
      expect(texto()).toContain('Estás consultando como root');
      expect(texto()).not.toContain('Reservar y comprar llegan');
    });
  });

  describe('Buscar regreso (B3)', () => {
    it('B3.1: invierte la ruta, fija la fecha de llegada y conserva los demás criterios menos el código', async () => {
      await abrir(`/vuelos?regreso=1005&clase=PRIMERA&pasajeros=2&precioMaximo=800000`);
      expect(fichaApi).toHaveBeenCalledWith('1005');
      expect(consulta()).toEqual({
        regreso: '1005',
        origen: ID_MED,
        destino: ID_BOG,
        fechaDesde: F1.iso,
        clase: 'PRIMERA',
        pasajeros: '2',
        precioMaximo: '800000',
      });
      expect(texto()).toContain('Buscando el regreso del vuelo 1005 (Bogotá → Medellín)');
      expect(texto(el().querySelector('h1')!)).toContain('Ida: Medellín a Bogotá');
      expect(el().querySelector<HTMLInputElement>('#busqueda-fecha-desde')!.value).toBe(F1.dmy);
      expect(el().querySelector<HTMLInputElement>('#busqueda-fecha-hasta')!.value).toBe('');
      expect(buscar).toHaveBeenLastCalledWith(
        {
          ...CRITERIOS_VACIOS,
          origen: ID_MED,
          destino: ID_BOG,
          fechaDesde: F1.iso,
          precioMaximo: 800000,
          clase: 'PRIMERA',
          pasajeros: 2,
        },
        'SALIDA',
        1,
      );
      // No se busca antes de resolver la ruta.
      expect(buscar).toHaveBeenCalledTimes(1);
    });

    it('B3.2: la fecha desde es el día de llegada en la hora del destino (puede ser el siguiente)', async () => {
      fichaApi.mockResolvedValue(
        ficha({ codigo: 1030, llegada: hora(F2.dmy, '06:10', 'Medellín') }),
      );
      await abrir('/vuelos?regreso=1030');
      expect(consulta()['fechaDesde']).toBe(F2.iso);
    });

    it('B3.3: desde la ficha, el resto queda con los valores por defecto', async () => {
      await abrir('/vuelos?regreso=1009');
      expect(consulta()).toEqual({
        regreso: '1009',
        origen: ID_MED,
        destino: ID_BOG,
        fechaDesde: F1.iso,
      });
      expect(el().querySelector('.pasajeros output')?.textContent).toBe('1');
    });

    it('desde una tarjeta, «Buscar regreso» conserva los criterios menos código, fechas, origen y destino', async () => {
      await abrir(
        `/vuelos?clase=PRIMERA&pasajeros=2&codigo=1005&origen=${ID_BOG}&fechaDesde=${F1.iso}`,
      );
      el().querySelector<HTMLButtonElement>('button.tarjeta__regreso')!.click();
      await asentar();
      expect(consulta()).toEqual({
        regreso: '1008',
        origen: ID_MED,
        destino: ID_BOG,
        fechaDesde: F1.iso,
        clase: 'PRIMERA',
        pasajeros: '2',
      });
      expect(consulta()['codigo']).toBeUndefined();
    });

    it('B3.4: cambiar un filtro y buscar usa los criterios nuevos y conserva el aviso', async () => {
      await abrir('/vuelos?regreso=1005');
      await aplicarEnCaja('Precio', '#filtro-precio', '300000');
      expect(buscar).toHaveBeenLastCalledWith(
        {
          ...CRITERIOS_VACIOS,
          origen: ID_MED,
          destino: ID_BOG,
          fechaDesde: F1.iso,
          precioMaximo: 300000,
        },
        'SALIDA',
        1,
      );
      expect(consulta()['regreso']).toBe('1005');
      expect(texto()).toContain('Buscando el regreso del vuelo 1005');
    });

    it('«Limpiar filtros» quita el aviso de regreso', async () => {
      await abrir('/vuelos?regreso=1005');
      el().querySelector<HTMLButtonElement>('.filtros__limpiar')!.click();
      await asentar();
      expect(consulta()).toEqual({});
      expect(texto()).not.toContain('Buscando el regreso');
    });

    it('cambiar el origen o el destino y buscar quita el aviso de regreso', async () => {
      await abrir('/vuelos?regreso=1005');
      (
        harness.routeDebugElement!.componentInstance as unknown as {
          origen: { set(v: string): void };
        }
      ).origen.set(ID_BOG);
      harness.detectChanges();
      el().querySelector<HTMLButtonElement>('button.buscador__accion')!.click();
      await asentar();
      expect(consulta()['regreso']).toBeUndefined();
      expect(texto()).not.toContain('Buscando el regreso');
    });

    it('B3.5: un código no numérico avisa y busca con los demás criterios de la URL', async () => {
      await abrir('/vuelos?regreso=abc&tipo=NACIONAL');
      expect(fichaApi).not.toHaveBeenCalled();
      expect(el().querySelector('app-aviso[role="alert"]')?.textContent).toContain(
        'No encontramos el vuelo abc',
      );
      expect(consulta()).toEqual({ tipo: 'NACIONAL' });
      expect(buscar).toHaveBeenLastCalledWith(
        { ...CRITERIOS_VACIOS, tipo: 'NACIONAL' },
        'SALIDA',
        1,
      );
    });

    it('B3.5: un vuelo que no existe (404) avisa y busca sin errores', async () => {
      fichaApi.mockRejectedValue(noEncontrado());
      await abrir('/vuelos?regreso=9999');
      expect(el().querySelector('app-aviso[role="alert"]')?.textContent).toContain(
        'No encontramos el vuelo 9999',
      );
      expect(consulta()).toEqual({});
      expect(buscar).toHaveBeenLastCalledWith(CRITERIOS_VACIOS, 'SALIDA', 1);
      expect(el().querySelector('.carga-error')).toBeNull();
    });
  });
});
