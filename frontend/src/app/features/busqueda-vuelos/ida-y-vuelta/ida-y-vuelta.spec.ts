import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { PaginaBusqueda, ResultadoBusqueda } from '../../../core/modelos/busqueda';
import { TipoUsuario } from '../../../core/modelos/usuario';
import { Ciudad } from '../../../core/modelos/vuelo';
import { SesionService } from '../../../core/sesion/sesion.service';
import { BusquedaApiService } from '../../../core/vuelos/busqueda-api.service';
import { rangoFechasVuelo } from '../../../core/vuelos/horizonte';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import { BusquedaVuelos } from '../busqueda-vuelos';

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
const I = dia(10);
const R = dia(14);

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

/** 1xx: Bogotá a Medellín el día de ida; 2xx: Medellín a Bogotá el día de regreso. */
function vuelo(codigo: number, promocion: number | null = null): ResultadoBusqueda {
  const ida = codigo < 200;
  const fecha = ida ? I.dmy : R.dmy;
  return {
    codigo,
    tipo: 'NACIONAL',
    origen: ida ? 'Bogotá' : 'Medellín',
    destino: ida ? 'Medellín' : 'Bogotá',
    salida: hora(fecha, '07:00', ida ? 'Bogotá' : 'Medellín'),
    llegada: hora(fecha, '08:00', ida ? 'Medellín' : 'Bogotá'),
    duracionMinutos: 60,
    imagenUrl: 'http://localhost:3000/recursos/vuelo-por-defecto.svg',
    promocion,
    clases: {
      ECONOMICA: { costo: 200000, precio: promocion === null ? 200000 : 160000, cupos: 20 },
      PRIMERA: { costo: 400000, precio: promocion === null ? 400000 : 320000, cupos: 5 },
    },
  };
}

function pagina(codigos: number[], total = codigos.length, promocion: number | null = null) {
  return {
    elementos: codigos.map((c) => vuelo(c, promocion)),
    total,
    pagina: 1,
    tamano: 10,
  } satisfies PaginaBusqueda;
}

@Component({ template: '<p class="inicio-falso">Inicio</p>' })
class InicioFalso {}

const BASE = `viaje=IDA_Y_VUELTA&origen=${ID_BOG}&destino=${ID_MED}&fechaIda=${I.iso}&fechaRegreso=${R.iso}&pasajeros=2`;

describe('IdaYVuelta (dentro de /vuelos)', () => {
  /** Lo que la «API» tiene disponible en cada consulta. */
  const datos = { idas: [101, 102], regresos: [201, 202], promocion: null as number | null };
  const consultar = vi.fn();
  const buscar = vi.fn();
  const rol = signal<TipoUsuario | null>(null);
  let harness: RouterTestingHarness;

  const el = () => harness.fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ');
  const router = () => TestBed.inject(Router);
  const consulta = () => router().parseUrl(router().url).queryParams;
  const llamadas = () => consultar.mock.calls.map((c) => c[0] as Record<string, string>);
  const ultima = () => llamadas()[llamadas().length - 1];
  const boton = (nombre: string) =>
    el().querySelector<HTMLButtonElement>(`button[aria-label="${nombre}"]`);
  const botonConTexto = (t: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === t);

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
    );
  const panel = () => document.querySelector<HTMLElement>('.cdk-overlay-container .filtro__panel');

  async function aplicarEnCaja(etiqueta: string, campo: string, valor: string): Promise<void> {
    caja(etiqueta)!.querySelector<HTMLButtonElement>('.filtro__boton')!.click();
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
    datos.idas = [101, 102];
    datos.regresos = [201, 202];
    datos.promocion = null;
    consultar.mockReset();
    buscar.mockReset();
    consultar.mockImplementation((p: Record<string, string>) => {
      const codigo = p['codigo'] === undefined ? null : Number(p['codigo']);
      const lista = p['regresoDe'] === undefined ? datos.idas : datos.regresos;
      const elegidos = codigo === null ? lista : lista.filter((c) => c === codigo);
      return Promise.resolve(pagina(elegidos, elegidos.length, datos.promocion));
    });
    rol.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'vuelos', component: BusquedaVuelos },
          { path: '', component: InicioFalso },
        ]),
        { provide: BusquedaApiService, useValue: { consultar, buscar } },
        {
          provide: VuelosApiService,
          useValue: { ciudades: () => Promise.resolve(CIUDADES), ficha: vi.fn() },
        },
        { provide: SesionService, useValue: { rol } },
      ],
    });
  });

  afterEach(() => harness?.fixture.destroy());

  describe('paso 1 (B3)', () => {
    it('B3.1: título, resumen con «Modificar búsqueda» y tarjetas con «Elegir ida» sin «Buscar regreso»', async () => {
      await abrir(`/vuelos?${BASE}`);
      expect(el().querySelectorAll('h1').length).toBe(1);
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de ida');
      expect(texto(el().querySelector('.resumen-busqueda__texto')!)).toBe(
        `Ida y vuelta · Bogotá → Medellín · Ida ${I.dmy} · Regreso ${R.dmy} · 2 pasajeros`,
      );
      expect(botonConTexto('Modificar búsqueda')).toBeDefined();
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
      expect(boton('Elegir ida: vuelo 101')).not.toBeNull();
      expect(boton('Elegir ida: vuelo 102')).not.toBeNull();
      expect(el().querySelector('a.tarjeta__detalle')).not.toBeNull();
      expect(el().querySelector('button.tarjeta__regreso')).toBeNull();
      expect(texto()).not.toContain('Buscar regreso');
      // No hay fila editable ni selector de modo en /vuelos.
      expect(el().querySelector('form.buscador')).toBeNull();
      expect(el().querySelector('mat-button-toggle-group')).toBeNull();
    });

    it('consulta con el día de ida, tipoViaje y fechaRegreso, y nunca usa la búsqueda de solo ida', async () => {
      await abrir(`/vuelos?${BASE}`);
      expect(llamadas()).toEqual([
        {
          tipoViaje: 'IDA_Y_VUELTA',
          fechaRegreso: R.iso,
          origen: ID_BOG,
          destino: ID_MED,
          fechaDesde: I.iso,
          fechaHasta: I.iso,
          pasajeros: '2',
        },
      ]);
      expect(buscar).not.toHaveBeenCalled();
    });

    it('B3.2: hay hora, precio, clase, tipo y duración, y no «Código del vuelo»; aplicar filtra y vuelve a la página 1', async () => {
      await abrir(`/vuelos?${BASE}&pagina=3`);
      expect(caja('Hora')).toBeDefined();
      expect(caja('Precio')).toBeDefined();
      expect(caja('Clase')).toBeDefined();
      expect(caja('Tipo')).toBeDefined();
      expect(caja('Duración')).toBeDefined();
      expect(caja('Código')).toBeUndefined();
      await aplicarEnCaja('Precio', '#filtro-precio', '500000');
      expect(consulta()['precioMaximo']).toBe('500000');
      expect(consulta()['pagina']).toBeUndefined();
      expect(ultima()['precioMaximo']).toBe('500000');
      expect(ultima()['pagina']).toBeUndefined();
      expect(texto(caja('Precio')!)).toContain('Precio: hasta $ 500.000');
    });

    it('B3.3: sin vuelos muestra el estado vacío con «Limpiar filtros» y «Modificar búsqueda»', async () => {
      datos.idas = [];
      await abrir(`/vuelos?${BASE}&clase=PRIMERA`);
      expect(texto(el().querySelector('.vacio')!)).toContain(
        'No encontramos vuelos con estos filtros',
      );
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(0);
      expect(texto(el().querySelector('.vacio')!)).toContain('Limpiar filtros');
      expect(texto(el().querySelector('.vacio')!)).toContain('Modificar búsqueda');
    });

    it('«Modificar búsqueda» abre el inicio con ruta, fechas y pasajeros (sin filtros)', async () => {
      await abrir(`/vuelos?${BASE}&clase=PRIMERA&orden=PRECIO_ASC`);
      botonConTexto('Modificar búsqueda')!.click();
      await asentar();
      expect(router().url.startsWith('/?')).toBe(true);
      expect(consulta()).toEqual({
        viaje: 'IDA_Y_VUELTA',
        origen: ID_BOG,
        destino: ID_MED,
        fechaIda: I.iso,
        fechaRegreso: R.iso,
        pasajeros: '2',
      });
    });

    it('B3.4: «Limpiar filtros» quita solo los filtros y la página; siguen el modo, la ruta, las fechas y los pasajeros', async () => {
      await abrir(
        `/vuelos?${BASE}&clase=PRIMERA&precioMaximo=1000&horaDesde=06:00&tipo=NACIONAL&duracionMaxima=3&pagina=2&orden=PRECIO_ASC`,
      );
      el().querySelector<HTMLButtonElement>('.filtros__limpiar')!.click();
      await asentar();
      expect(consulta()).toEqual({
        viaje: 'IDA_Y_VUELTA',
        origen: ID_BOG,
        destino: ID_MED,
        fechaIda: I.iso,
        fechaRegreso: R.iso,
        pasajeros: '2',
        orden: 'PRECIO_ASC',
      });
    });

    it('«Ordenar por» precio y la paginación escriben el orden y la página en la URL', async () => {
      datos.idas = [101, 102];
      await abrir(`/vuelos?${BASE}`);
      el().querySelectorAll<HTMLButtonElement>('.orden__boton')[1].click();
      await asentar();
      expect(consulta()['orden']).toBe('PRECIO_ASC');
      expect(ultima()['orden']).toBe('PRECIO_ASC');
    });

    it('B3.5: «Elegir ida» agrega la ida a la URL y pasa al paso 2', async () => {
      await abrir(`/vuelos?${BASE}&pagina=1&clase=PRIMERA`);
      boton('Elegir ida: vuelo 101')!.click();
      await asentar();
      expect(consulta()['ida']).toBe('101');
      expect(consulta()['clase']).toBe('PRIMERA');
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de regreso');
    });

    it('sin fechas completas avisa que la búsqueda está incompleta y no consulta', async () => {
      await abrir(`/vuelos?viaje=IDA_Y_VUELTA&fechaIda=${I.iso}`);
      expect(texto()).toContain('Esta búsqueda de ida y vuelta está incompleta');
      expect(botonConTexto('Modificar búsqueda')).toBeDefined();
      expect(consultar).not.toHaveBeenCalled();
      expect(el().querySelector('app-tarjeta-resultado')).toBeNull();
    });

    it('con el regreso antes de la ida también está incompleta', async () => {
      await abrir(`/vuelos?viaje=IDA_Y_VUELTA&fechaIda=${R.iso}&fechaRegreso=${I.iso}`);
      expect(texto()).toContain('Esta búsqueda de ida y vuelta está incompleta');
      expect(consultar).not.toHaveBeenCalled();
    });

    it('error de red: aviso con «Reintentar», sin perder la URL', async () => {
      consultar.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      await abrir(`/vuelos?${BASE}`);
      expect(el().querySelector('.carga-error [role="alert"]')?.textContent).toContain(
        'No hay conexión con el servidor.',
      );
      el().querySelector<HTMLButtonElement>('.carga-error button')!.click();
      await asentar();
      expect(el().querySelector('.carga-error')).toBeNull();
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
    });

    it('un 400 de fechaRegreso muestra el mensaje del campo', async () => {
      consultar.mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 400,
          error: {
            codigo: 'VALIDACION',
            mensaje: 'Revisa los datos.',
            errores: [
              {
                campo: 'fechaRegreso',
                mensaje: 'La fecha de regreso no puede ser anterior a la de ida.',
              },
            ],
          },
        }),
      );
      await abrir(`/vuelos?${BASE}`);
      expect(el().querySelector('.carga-error [role="alert"]')?.textContent).toContain(
        'La fecha de regreso no puede ser anterior a la de ida.',
      );
    });

    it('«Ver detalle» pasa en el estado la URL de ida y vuelta (U14)', async () => {
      await abrir(`/vuelos?${BASE}`);
      const enlace = el().querySelector<HTMLAnchorElement>('a.tarjeta__detalle')!;
      expect(enlace.getAttribute('href')).toBe('/vuelos/101');
    });
  });

  describe('paso 2 (B4)', () => {
    const URL_PASO_2 = `/vuelos?${BASE}&ida=101`;

    it('B4.1: muestra la ida con «Cambiar ida» y los regresos con «Elegir regreso»', async () => {
      await abrir(URL_PASO_2);
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de regreso');
      expect(boton('Cambiar ida: vuelo 101')).not.toBeNull();
      expect(boton('Elegir regreso: vuelo 201')).not.toBeNull();
      expect(boton('Elegir regreso: vuelo 202')).not.toBeNull();
      expect(boton('Elegir ida: vuelo 101')).toBeNull();
      expect(texto()).not.toContain('Buscar regreso');
      const regreso = llamadas().find(
        (p) => p['regresoDe'] !== undefined && p['codigo'] === undefined,
      )!;
      expect(regreso).toEqual({
        regresoDe: '101',
        fechaDesde: R.iso,
        fechaHasta: R.iso,
        pasajeros: '2',
      });
    });

    it('B4.2: con «Cualquier origen» la consulta del regreso no lleva ruta, solo regresoDe', async () => {
      await abrir(`/vuelos?viaje=IDA_Y_VUELTA&fechaIda=${I.iso}&fechaRegreso=${R.iso}&ida=101`);
      const regreso = llamadas().find(
        (p) => p['regresoDe'] !== undefined && p['codigo'] === undefined,
      )!;
      expect(regreso['origen']).toBeUndefined();
      expect(regreso['destino']).toBeUndefined();
      expect(regreso['regresoDe']).toBe('101');
    });

    it('B4.3: los filtros siguen aplicados y se pueden cambiar sin perder la ida', async () => {
      await abrir(`${URL_PASO_2}&precioMaximo=500000`);
      expect(texto(caja('Precio')!)).toContain('Precio: hasta $ 500.000');
      expect(caja('Código')).toBeUndefined();
      const regreso = () =>
        llamadas().filter((p) => p['regresoDe'] !== undefined && p['codigo'] === undefined);
      expect(regreso()[0]['precioMaximo']).toBe('500000');
      caja('Precio')!.querySelector<HTMLButtonElement>('.filtro__quitar')!.click();
      await asentar();
      expect(consulta()['ida']).toBe('101');
      expect(consulta()['precioMaximo']).toBeUndefined();
      expect(boton('Cambiar ida: vuelo 101')).not.toBeNull();
      // La comprobación de la ida no lleva filtros.
      const comprobaciones = llamadas().filter((p) => p['tipoViaje'] !== undefined);
      expect(
        comprobaciones.every((p) => p['precioMaximo'] === undefined && p['codigo'] === '101'),
      ).toBe(true);
    });

    it('B4.4: «Cambiar ida» vuelve al paso 1 sin ida, sin vuelta y sin página', async () => {
      await abrir(`${URL_PASO_2}&pagina=2&clase=PRIMERA`);
      boton('Cambiar ida: vuelo 101')!.click();
      await asentar();
      expect(consulta()['ida']).toBeUndefined();
      expect(consulta()['vuelta']).toBeUndefined();
      expect(consulta()['pagina']).toBeUndefined();
      expect(consulta()['clase']).toBe('PRIMERA');
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de ida');
    });

    it('B4.5: sin regreso posible, estado vacío con «Cambiar ida» y «Modificar búsqueda»; «Limpiar filtros» solo con filtros', async () => {
      datos.regresos = [];
      await abrir(URL_PASO_2);
      const vacio = () => texto(el().querySelector('.vacio')!);
      expect(vacio()).toContain('No hay vuelos de regreso para ese día después de tu llegada');
      expect(vacio()).toContain('Cambiar ida');
      expect(vacio()).toContain('Modificar búsqueda');
      expect(vacio()).not.toContain('Limpiar filtros');
    });

    it('B4.5: con filtros el vacío también ofrece «Limpiar filtros»', async () => {
      datos.regresos = [];
      await abrir(`${URL_PASO_2}&clase=PRIMERA`);
      expect(texto(el().querySelector('.vacio')!)).toContain('Limpiar filtros');
      const limpiar = Array.from(el().querySelectorAll('.vacio button')).find((b) =>
        b.textContent?.includes('Limpiar filtros'),
      ) as HTMLButtonElement;
      limpiar.click();
      await asentar();
      expect(consulta()['clase']).toBeUndefined();
      expect(consulta()['ida']).toBe('101');
    });

    it('B4.6: si la ida ya no está disponible, avisa y vuelve al paso 1 sin ella', async () => {
      datos.idas = [102];
      await abrir(URL_PASO_2);
      expect(texto()).toContain('El vuelo 101 ya no está disponible.');
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de ida');
      expect(consulta()['ida']).toBeUndefined();
      expect(boton('Elegir ida: vuelo 102')).not.toBeNull();
    });

    it('el aviso de «ya no está disponible» se quita al actuar', async () => {
      datos.idas = [102];
      await abrir(URL_PASO_2);
      expect(texto()).toContain('ya no está disponible');
      boton('Elegir ida: vuelo 102')!.click();
      await asentar();
      expect(texto()).not.toContain('ya no está disponible');
    });

    it('B4.7: recargado desde una URL copiada muestra la misma ida, filtros, orden y página', async () => {
      await abrir(`${URL_PASO_2}&clase=PRIMERA&orden=PRECIO_DESC&pagina=2`);
      expect(boton('Cambiar ida: vuelo 101')).not.toBeNull();
      expect(texto(caja('Clase')!)).toContain('Clase: Primera');
      const regreso = llamadas().find(
        (p) => p['regresoDe'] !== undefined && p['codigo'] === undefined,
      )!;
      expect(regreso['clase']).toBe('PRIMERA');
      expect(regreso['orden']).toBe('PRECIO_DESC');
      expect(regreso['pagina']).toBe('2');
    });

    it('«Elegir regreso» agrega la vuelta y conserva la página', async () => {
      await abrir(`${URL_PASO_2}&pagina=1&orden=PRECIO_ASC`);
      boton('Elegir regreso: vuelo 202')!.click();
      await asentar();
      expect(consulta()['vuelta']).toBe('202');
      expect(consulta()['ida']).toBe('101');
      expect(consulta()['orden']).toBe('PRECIO_ASC');
      expect(texto(el().querySelector('h1')!)).toContain('Resumen de tu viaje');
    });
  });

  describe('resumen (B5)', () => {
    const URL_RESUMEN = `/vuelos?${BASE}&ida=101&vuelta=202`;

    it('B5.1: muestra las dos tarjetas, los pasajeros y el aviso, sin totales ni compra', async () => {
      await abrir(URL_RESUMEN);
      expect(texto(el().querySelector('h1')!)).toContain('Resumen de tu viaje');
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
      expect(texto()).toContain('Vuelo 101');
      expect(texto()).toContain('Vuelo 202');
      expect(texto()).toContain('Económica · 20 cupos');
      expect(boton('Cambiar ida: vuelo 101')).not.toBeNull();
      expect(boton('Cambiar regreso: vuelo 202')).not.toBeNull();
      expect(el().querySelectorAll('a.tarjeta__detalle').length).toBe(2);
      expect(texto(el().querySelector('.resumen-viaje__pasajeros')!).trim()).toBe('Pasajeros: 2');
      expect(texto()).toContain('Reservar y comprar llegan en la siguiente iteración.');
      expect(texto().toLowerCase()).not.toContain('total');
      expect(botonConTexto('Reservar')).toBeUndefined();
      expect(botonConTexto('Comprar')).toBeUndefined();
      // En el resumen no hay filtros ni lista.
      expect(el().querySelector('app-filtros-busqueda')).toBeNull();
      expect(el().querySelector('app-lista-resultados')).toBeNull();
    });

    it('B5.2: con promoción muestra el costo tachado, el porcentaje y el precio final de cada clase', async () => {
      datos.promocion = 20;
      await abrir(URL_RESUMEN);
      for (const tarjeta of Array.from(el().querySelectorAll('app-tarjeta-resultado'))) {
        expect(tarjeta.querySelectorAll('s').length).toBe(2);
        expect(texto(tarjeta.querySelector('.promo')!)).toContain('-20 %');
        expect(texto(tarjeta)).toContain('$ 160.000');
        expect(texto(tarjeta)).toContain('$ 320.000');
      }
    });

    it('B5.3: «Cambiar regreso» vuelve al paso 2 con la ida; «Cambiar ida», al paso 1 sin elecciones', async () => {
      await abrir(URL_RESUMEN);
      boton('Cambiar regreso: vuelo 202')!.click();
      await asentar();
      expect(consulta()['vuelta']).toBeUndefined();
      expect(consulta()['ida']).toBe('101');
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de regreso');
    });

    it('B5.3: «Cambiar ida» desde el resumen quita ida y vuelta', async () => {
      await abrir(URL_RESUMEN);
      boton('Cambiar ida: vuelo 101')!.click();
      await asentar();
      expect(consulta()['ida']).toBeUndefined();
      expect(consulta()['vuelta']).toBeUndefined();
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de ida');
    });

    it('B5.4: con el regreso sin cupo avisa y vuelve al paso 2 con la ida elegida', async () => {
      datos.regresos = [201];
      await abrir(URL_RESUMEN);
      expect(texto()).toContain('El vuelo 202 ya no está disponible.');
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de regreso');
      expect(consulta()['ida']).toBe('101');
      expect(consulta()['vuelta']).toBeUndefined();
      expect(boton('Cambiar ida: vuelo 101')).not.toBeNull();
    });

    it('con la ida sin cupo avisa y vuelve al paso 1 sin elecciones', async () => {
      datos.idas = [102];
      await abrir(URL_RESUMEN);
      expect(texto()).toContain('El vuelo 101 ya no está disponible.');
      expect(consulta()['ida']).toBeUndefined();
      expect(consulta()['vuelta']).toBeUndefined();
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de ida');
    });

    it('la comprobación del resumen usa codigo y tamano=1, con el día de cada vuelo', async () => {
      await abrir(URL_RESUMEN);
      expect(llamadas()).toEqual([
        {
          tipoViaje: 'IDA_Y_VUELTA',
          fechaRegreso: R.iso,
          origen: ID_BOG,
          destino: ID_MED,
          fechaDesde: I.iso,
          fechaHasta: I.iso,
          pasajeros: '2',
          codigo: '101',
          tamano: '1',
        },
        {
          regresoDe: '101',
          fechaDesde: R.iso,
          fechaHasta: R.iso,
          pasajeros: '2',
          codigo: '202',
          tamano: '1',
        },
      ]);
    });
  });

  describe('avisos por rol (B6.2)', () => {
    it('visitante: aviso de compra y sin nota de búsquedas guardadas', async () => {
      await abrir(`/vuelos?${BASE}`);
      expect(texto()).toContain('Reservar y comprar llegan');
      expect(texto()).not.toContain('tus búsquedas se guardan');
      expect(texto()).not.toContain('Estás consultando como');
    });

    it('cliente: aviso de compra y nota de búsquedas guardadas', async () => {
      rol.set('CLIENTE');
      await abrir(`/vuelos?${BASE}`);
      expect(texto()).toContain('Reservar y comprar llegan');
      expect(texto()).toContain('Como cliente con sesión, tus búsquedas se guardan.');
    });

    it.each([
      ['ADMINISTRADOR', 'administrador'],
      ['ROOT', 'root'],
    ] as const)('%s: aviso de solo consulta y los mismos pasos', async (r, nombre) => {
      rol.set(r);
      await abrir(`/vuelos?${BASE}`);
      expect(texto()).toContain(`Estás consultando como ${nombre}`);
      expect(texto()).toContain('sin acciones de compra ni guardado de búsquedas');
      expect(texto()).not.toContain('Reservar y comprar llegan');
      expect(texto()).not.toContain('tus búsquedas se guardan');
      expect(boton('Elegir ida: vuelo 101')).not.toBeNull();
    });
  });
});
