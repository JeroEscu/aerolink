import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { BilleteraApiService } from '../../../core/billetera/billetera-api.service';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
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
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
  },
  {
    id: ID_MED,
    nombre: 'Medellín',
    codigoPais: 'CO',
    zonaHoraria: 'America/Bogota',
    habilitadaInternacional: true,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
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
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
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
const SOLO = `viaje=SOLO_IDA&origen=${ID_BOG}&destino=${ID_MED}&fechaIda=${I.iso}&pasajeros=2`;

describe('ModoViaje (flujo 1, dentro de /vuelos)', () => {
  /** Lo que la «API» tiene disponible en cada consulta. */
  const datos = { idas: [101, 102], regresos: [201, 202], promocion: null as number | null };
  const consultar = vi.fn();
  const buscar = vi.fn();
  const cotizar = vi.fn();
  const consultarBilletera = vi.fn();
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
  const botonQueDice = (t: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.includes(t));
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
    buscar.mockResolvedValue(pagina([]));
    consultar.mockImplementation((p: Record<string, string>) => {
      const codigo = p['codigo'] === undefined ? null : Number(p['codigo']);
      const lista = p['regresoDe'] === undefined ? datos.idas : datos.regresos;
      const elegidos = codigo === null ? lista : lista.filter((c) => c === codigo);
      // Pedir una página posterior a la 1 supone que existe: el total la cubre.
      const total = Number(p['pagina'] ?? 1) > 1 ? 100 : elegidos.length;
      return Promise.resolve(pagina(elegidos, total, datos.promocion));
    });
    rol.set(null);
    cotizar.mockReset();
    consultarBilletera.mockReset();
    consultarBilletera.mockResolvedValue({ menorDeEdad: false, tarjetas: [] });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'vuelos', component: BusquedaVuelos },
          { path: '', component: InicioFalso },
          { path: 'reservar/viajeros', component: InicioFalso },
          { path: 'iniciar-sesion', component: InicioFalso },
        ]),
        { provide: BusquedaApiService, useValue: { consultar, buscar } },
        {
          provide: VuelosApiService,
          useValue: { ciudades: () => Promise.resolve(CIUDADES), ficha: vi.fn() },
        },
        { provide: SesionService, useValue: { rol } },
        {
          provide: BilleteraApiService,
          useValue: { consultar: consultarBilletera },
        },
        { provide: ReservasApiService, useValue: { cotizar } },
      ],
    });
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    harness?.fixture.destroy();
  });

  describe('ida y vuelta: paso 1', () => {
    it('título, resumen con «Modificar búsqueda» y tarjetas con «Elegir ida» sin «Buscar regreso»', async () => {
      await abrir(`/vuelos?${BASE}`);
      expect(el().querySelectorAll('h1').length).toBe(1);
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de ida');
      expect(texto(el().querySelector('.resumen-busqueda__texto')!)).toBe(
        `Ida y vuelta · Bogotá → Medellín · Salida ${I.dmy} · Regreso ${R.dmy} · 2 pasajeros`,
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

    it('hay hora, precio, clase y duración, y no «Tipo de vuelo» ni «Código del vuelo»; aplicar filtra y vuelve a la página 1', async () => {
      await abrir(`/vuelos?${BASE}&pagina=3`);
      expect(caja('Hora')).toBeDefined();
      expect(caja('Precio')).toBeDefined();
      expect(caja('Clase')).toBeDefined();
      expect(caja('Tipo')).toBeUndefined();
      expect(caja('Duración')).toBeDefined();
      expect(caja('Código')).toBeUndefined();
      await aplicarEnCaja('Precio', '#filtro-precio-maximo', '500000');
      expect(consulta()['precioMaximo']).toBe('500000');
      expect(consulta()['pagina']).toBeUndefined();
      expect(ultima()['precioMaximo']).toBe('500000');
      expect(ultima()['pagina']).toBeUndefined();
      expect(texto(caja('Precio')!)).toContain('Precio: hasta $500.000');
    });

    it('sin vuelos muestra el estado vacío con «Limpiar filtros» y «Modificar búsqueda»', async () => {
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

    it('«Limpiar filtros» quita solo los filtros y la página; siguen el modo, la ruta, las fechas y los pasajeros', async () => {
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

    it('«Elegir ida» agrega la ida a la URL y pasa al paso 2', async () => {
      await abrir(`/vuelos?${BASE}&pagina=1&clase=PRIMERA`);
      boton('Elegir ida: vuelo 101')!.click();
      await asentar();
      expect(consulta()['ida']).toBe('101');
      expect(consulta()['clase']).toBe('PRIMERA');
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de regreso');
    });

    it('sin fechas completas avisa que la búsqueda está incompleta y no consulta', async () => {
      await abrir(
        `/vuelos?viaje=IDA_Y_VUELTA&origen=${ID_BOG}&destino=${ID_MED}&fechaIda=${I.iso}`,
      );
      expect(texto()).toContain('Esta búsqueda está incompleta');
      expect(botonConTexto('Modificar búsqueda')).toBeDefined();
      expect(consultar).not.toHaveBeenCalled();
      expect(el().querySelector('app-tarjeta-resultado')).toBeNull();
    });

    it('con el regreso antes de la ida también está incompleta', async () => {
      await abrir(
        `/vuelos?viaje=IDA_Y_VUELTA&origen=${ID_BOG}&destino=${ID_MED}&fechaIda=${R.iso}&fechaRegreso=${I.iso}`,
      );
      expect(texto()).toContain('Esta búsqueda está incompleta');
      expect(consultar).not.toHaveBeenCalled();
    });

    const fechasUrl = `fechaIda=${I.iso}&fechaRegreso=${R.iso}`;
    it.each([
      `viaje=IDA_Y_VUELTA&${fechasUrl}`,
      `viaje=IDA_Y_VUELTA&origen=${ID_BOG}&${fechasUrl}`,
      `viaje=IDA_Y_VUELTA&destino=${ID_MED}&${fechasUrl}`,
      `viaje=IDA_Y_VUELTA&origen=${ID_BOG}&destino=${ID_BOG}&${fechasUrl}`,
      `viaje=SOLO_IDA&fechaIda=${I.iso}`,
      `viaje=SOLO_IDA&origen=${ID_BOG}&destino=${ID_BOG}&fechaIda=${I.iso}`,
    ])('sin ruta válida (%s) está incompleta, avisa y no consulta', async (url) => {
      await abrir(`/vuelos?${url}`);
      expect(texto()).toContain('Esta búsqueda está incompleta');
      expect(botonConTexto('Modificar búsqueda')).toBeDefined();
      expect(el().querySelector('app-tarjeta-resultado')).toBeNull();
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

    it('«Ver detalle» pasa en el estado la URL de ida y vuelta', async () => {
      await abrir(`/vuelos?${BASE}`);
      const enlace = el().querySelector<HTMLAnchorElement>('a.tarjeta__detalle')!;
      expect(enlace.getAttribute('href')).toBe('/vuelos/101');
    });
  });

  describe('paso 2', () => {
    const URL_PASO_2 = `/vuelos?${BASE}&ida=101`;

    it('muestra la ida con «Cambiar ida» y los regresos con «Elegir regreso»', async () => {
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

    it('la consulta del regreso no lleva ruta, solo regresoDe y el día de regreso', async () => {
      await abrir(URL_PASO_2);
      const regreso = llamadas().find(
        (p) => p['regresoDe'] !== undefined && p['codigo'] === undefined,
      )!;
      expect(regreso['origen']).toBeUndefined();
      expect(regreso['destino']).toBeUndefined();
      expect(regreso['regresoDe']).toBe('101');
      expect(regreso['fechaDesde']).toBe(R.iso);
    });

    const regresoPedido = () =>
      llamadas().filter((p) => p['regresoDe'] !== undefined && p['codigo'] === undefined);

    it('los filtros del regreso van antes de la lista, sin tipo ni código, y se cambian sin perder la ida', async () => {
      await abrir(`${URL_PASO_2}&rPrecioMaximo=500000`);
      // Un solo panel de filtros, el del regreso, entre la tarjeta de la ida y la lista.
      expect(el().querySelectorAll('app-filtros-busqueda').length).toBe(1);
      const filtros = el().querySelector('app-filtros-busqueda')!;
      const lista = el().querySelector('app-lista-resultados')!;
      expect(
        filtros.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(texto(caja('Precio')!)).toContain('Precio: hasta $500.000');
      expect(caja('Hora')).toBeDefined();
      expect(caja('Clase')).toBeDefined();
      expect(caja('Duración')).toBeDefined();
      expect(caja('Tipo')).toBeUndefined();
      expect(caja('Código')).toBeUndefined();
      expect(regresoPedido()[0]['precioMaximo']).toBe('500000');
      caja('Precio')!.querySelector<HTMLButtonElement>('.filtro__quitar')!.click();
      await asentar();
      expect(consulta()['ida']).toBe('101');
      expect(consulta()['rPrecioMaximo']).toBeUndefined();
      expect(consulta()['precioMaximo']).toBeUndefined();
      expect(boton('Cambiar ida: vuelo 101')).not.toBeNull();
      // La comprobación de la ida no lleva filtros.
      const comprobaciones = llamadas().filter((p) => p['tipoViaje'] !== undefined);
      expect(
        comprobaciones.every((p) => p['precioMaximo'] === undefined && p['codigo'] === '101'),
      ).toBe(true);
    });

    it('«Elegir ida» copia los filtros de la ida a los del regreso (r*) y la lista de ida los conserva', async () => {
      await abrir(
        `/vuelos?${BASE}&clase=PRIMERA&precioMinimo=100000&precioMaximo=500000&horaDesde=06:00`,
      );
      boton('Elegir ida: vuelo 101')!.click();
      await asentar();
      expect(consulta()).toMatchObject({
        ida: '101',
        clase: 'PRIMERA',
        precioMaximo: '500000',
        horaDesde: '06:00',
        rClase: 'PRIMERA',
        rPrecioMinimo: '100000',
        rPrecioMaximo: '500000',
        rHoraDesde: '06:00',
      });
      expect(texto(caja('Clase')!)).toContain('Clase: Primera');
      const regreso = regresoPedido().pop()!;
      expect(regreso).toMatchObject({
        regresoDe: '101',
        clase: 'PRIMERA',
        precioMinimo: '100000',
        precioMaximo: '500000',
        horaDesde: '06:00',
      });
    });

    it('cambiar un filtro del regreso no toca los de la ida; la consulta usa los r*', async () => {
      await abrir(`${URL_PASO_2}&clase=PRIMERA&rClase=PRIMERA&pagina=2`);
      await aplicarEnCaja('Precio', '#filtro-precio-maximo', '300000');
      expect(consulta()).toMatchObject({
        clase: 'PRIMERA',
        rClase: 'PRIMERA',
        rPrecioMaximo: '300000',
        ida: '101',
      });
      expect(consulta()['precioMaximo']).toBeUndefined();
      expect(consulta()['pagina']).toBeUndefined();
      expect(regresoPedido().pop()!['precioMaximo']).toBe('300000');
    });

    it('el mínimo del regreso va en rPrecioMinimo y no toca el de la ida', async () => {
      await abrir(`${URL_PASO_2}&precioMinimo=1000`);
      await aplicarEnCaja('Precio', '#filtro-precio-minimo', '200000');
      expect(consulta()).toMatchObject({ precioMinimo: '1000', rPrecioMinimo: '200000' });
      expect(regresoPedido().pop()!['precioMinimo']).toBe('200000');
    });

    it('en el flujo 1 el mínimo se aplica y se manda a la API', async () => {
      await abrir(`/vuelos?${BASE}`);
      await aplicarEnCaja('Precio', '#filtro-precio-minimo', '100000');
      expect(consulta()['precioMinimo']).toBe('100000');
      expect(ultima()['precioMinimo']).toBe('100000');
      expect(texto(caja('Precio')!)).toContain('Precio: desde $100.000');
    });

    it('la consulta del regreso usa los filtros r*, no los de la ida', async () => {
      await abrir(`${URL_PASO_2}&clase=PRIMERA&precioMaximo=1000&rClase=ECONOMICA`);
      const regreso = regresoPedido()[0];
      expect(regreso['clase']).toBe('ECONOMICA');
      expect(regreso['precioMaximo']).toBeUndefined();
    });

    it('«Cambiar ida» vuelve al paso 1 sin ida, vuelta, r* ni página, con los filtros de la ida intactos', async () => {
      await abrir(
        `${URL_PASO_2}&clase=PRIMERA&precioMaximo=500000&rClase=ECONOMICA&rHoraDesde=06:00`,
      );
      boton('Cambiar ida: vuelo 101')!.click();
      await asentar();
      expect(consulta()['ida']).toBeUndefined();
      expect(consulta()['vuelta']).toBeUndefined();
      expect(consulta()['pagina']).toBeUndefined();
      expect(consulta()['rClase']).toBeUndefined();
      expect(consulta()['rHoraDesde']).toBeUndefined();
      expect(consulta()['clase']).toBe('PRIMERA');
      expect(consulta()['precioMaximo']).toBe('500000');
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de ida');
      expect(texto(caja('Clase')!)).toContain('Clase: Primera');
    });

    it('«Limpiar filtros» del panel del regreso borra solo los r* y conserva los de la ida', async () => {
      await abrir(
        `${URL_PASO_2}&clase=PRIMERA&rClase=ECONOMICA&rPrecioMaximo=1000&rHoraDesde=06:00&pagina=2&orden=PRECIO_ASC`,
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
        clase: 'PRIMERA',
        orden: 'PRECIO_ASC',
        ida: '101',
      });
    });

    it('sin regreso posible, estado vacío con «Cambiar ida» y «Modificar búsqueda»; «Limpiar filtros» solo con filtros', async () => {
      datos.regresos = [];
      await abrir(URL_PASO_2);
      const vacio = () => texto(el().querySelector('.vacio')!);
      expect(vacio()).toContain('No hay vuelos de regreso para ese día después de tu llegada');
      expect(vacio()).toContain('Cambiar ida');
      expect(vacio()).toContain('Modificar búsqueda');
      expect(vacio()).not.toContain('Limpiar filtros');
    });

    it('filtros de la ida sin filtros del regreso no ofrecen «Limpiar filtros» en el vacío', async () => {
      datos.regresos = [];
      await abrir(`${URL_PASO_2}&clase=PRIMERA`);
      expect(texto(el().querySelector('.vacio')!)).not.toContain('Limpiar filtros');
    });

    it('con filtros del regreso el vacío ofrece «Limpiar filtros», que borra solo los r*', async () => {
      datos.regresos = [];
      await abrir(`${URL_PASO_2}&clase=PRIMERA&rClase=ECONOMICA`);
      expect(texto(el().querySelector('.vacio')!)).toContain('Limpiar filtros');
      const limpiar = Array.from(el().querySelectorAll('.vacio button')).find((b) =>
        b.textContent?.includes('Limpiar filtros'),
      ) as HTMLButtonElement;
      limpiar.click();
      await asentar();
      expect(consulta()['rClase']).toBeUndefined();
      expect(consulta()['clase']).toBe('PRIMERA');
      expect(consulta()['ida']).toBe('101');
    });

    it('si la ida ya no está disponible, avisa y vuelve al paso 1 sin ella', async () => {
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

    it('recargado desde una URL copiada muestra la misma ida, filtros, orden y página', async () => {
      await abrir(`${URL_PASO_2}&rClase=PRIMERA&orden=PRECIO_DESC&pagina=2`);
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

  describe('resumen', () => {
    const URL_RESUMEN = `/vuelos?${BASE}&ida=101&vuelta=202`;

    it('muestra las dos tarjetas con su clase, el panel con el total y «Reservar» y «Agregar al carrito», sin aviso de compra', async () => {
      await abrir(URL_RESUMEN);
      expect(texto(el().querySelector('h1')!)).toContain('Resumen de tu viaje');
      expect(el().querySelectorAll('app-resumen-viaje .vuelo').length).toBe(2);
      expect(texto()).toContain('Vuelo 101');
      expect(texto()).toContain('Vuelo 202');
      expect(texto()).toContain('por tiquete · 20 cupos disponibles');
      expect(boton('Cambiar ida: vuelo 101')).not.toBeNull();
      expect(boton('Cambiar regreso: vuelo 202')).not.toBeNull();
      expect(el().querySelectorAll('a.vuelo__detalle').length).toBe(2);
      expect(texto(el().querySelector('app-panel-tu-viaje')!)).toContain('Total$800.000');
      expect(texto()).not.toContain('Reservar y comprar llegan');
      expect(botonQueDice('Agregar al carrito')).toBeDefined();
      expect(botonQueDice('Reservar')).toBeDefined();
      expect(botonConTexto('Comprar')).toBeUndefined();
      // En el resumen no hay filtros ni lista.
      expect(el().querySelector('app-filtros-busqueda')).toBeNull();
      expect(el().querySelector('app-lista-resultados')).toBeNull();
    });

    describe('clase y «Reservar» (HU-15)', () => {
      const radios = (tramo: string) =>
        Array.from(el().querySelectorAll<HTMLInputElement>(`input[name="clase-${tramo}"]`));
      const reservar = () => botonQueDice('Reservar')!;

      it('cambiar la clase de un vuelo la deja en la URL, sin recargar el resumen, y actualiza el total', async () => {
        await abrir(URL_RESUMEN);
        const antes = consultar.mock.calls.length;
        radios('vuelta')[1].click();
        await asentar();
        expect(consulta()['claseVuelta']).toBe('PRIMERA');
        expect(consulta()['claseIda']).toBeUndefined();
        expect(consultar.mock.calls.length).toBe(antes);
        expect(texto(el().querySelector('app-panel-tu-viaje')!)).toContain('Total$1.200.000');
        expect(radios('vuelta')[1].checked).toBe(true);
      });

      it('la clase de la URL (recargar, volver atrás) se conserva', async () => {
        await abrir(`${URL_RESUMEN}&claseIda=PRIMERA&claseVuelta=PRIMERA`);
        expect(radios('ida')[1].checked).toBe(true);
        expect(radios('vuelta')[1].checked).toBe(true);
        expect(texto(el().querySelector('app-panel-tu-viaje')!)).toContain('Total$1.600.000');
      });

      it('con el filtro de clase de la búsqueda, el resumen abre con esa clase (X5)', async () => {
        await abrir(`${URL_RESUMEN}&clase=PRIMERA`);
        expect(radios('ida')[1].checked).toBe(true);
      });

      it('«Cambiar regreso» conserva la clase de la ida y descarta la del regreso', async () => {
        await abrir(`${URL_RESUMEN}&claseIda=PRIMERA&claseVuelta=PRIMERA`);
        boton('Cambiar regreso: vuelo 202')!.click();
        await asentar();
        expect(consulta()['claseIda']).toBe('PRIMERA');
        expect(consulta()['claseVuelta']).toBeUndefined();
      });

      it('el visitante que pulsa «Reservar» ve el diálogo para iniciar sesión o crear cuenta', async () => {
        await abrir(URL_RESUMEN);
        reservar().click();
        await asentar();
        await vi.waitFor(() =>
          expect(document.querySelector('.cdk-overlay-container')?.textContent).toContain(
            'Inicia sesión para continuar',
          ),
        );
        const botones = Array.from(
          document.querySelectorAll('.cdk-overlay-container mat-dialog-actions button'),
        ).map((b) => b.textContent?.trim());
        expect(botones).toEqual(['Cancelar', 'Crear cuenta', 'Iniciar sesión']);
        expect(cotizar).not.toHaveBeenCalled();
      });

      it('el cliente adulto cotiza con las clases y pasa a viajeros con el resumen como «volver»', async () => {
        rol.set('CLIENTE');
        cotizar.mockResolvedValue({ vuelos: [], total: '800000' });
        await abrir(`${URL_RESUMEN}&claseVuelta=PRIMERA`);
        reservar().click();
        await asentar();
        expect(cotizar).toHaveBeenCalledWith({
          pasajeros: 2,
          vuelos: [
            { codigo: 101, clase: 'ECONOMICA' },
            { codigo: 202, clase: 'PRIMERA' },
          ],
        });
        const url = new URL(router().url, 'http://x');
        expect(url.pathname).toBe('/reservar/viajeros');
        expect(url.searchParams.get('ida')).toBe('101');
        expect(url.searchParams.get('claseIda')).toBe('ECONOMICA');
        expect(url.searchParams.get('vuelta')).toBe('202');
        expect(url.searchParams.get('claseVuelta')).toBe('PRIMERA');
        expect(url.searchParams.get('pasajeros')).toBe('2');
        const volver = new URL(url.searchParams.get('volver')!, 'http://x');
        expect(volver.pathname).toBe('/vuelos');
        expect(volver.searchParams.get('claseVuelta')).toBe('PRIMERA');
        expect(volver.searchParams.get('vuelta')).toBe('202');
      });

      it('si la comprobación falla, el error sale sobre el panel y no se abre el formulario', async () => {
        rol.set('CLIENTE');
        cotizar.mockRejectedValue(
          new HttpErrorResponse({
            status: 409,
            error: {
              codigo: 'LIMITE_TIQUETES',
              mensaje:
                'Superas el límite de 5 tiquetes. Ya tienes 3 tiquetes reservados en el vuelo 101. Solo puedes reservar 2 más.',
            },
          }),
        );
        await abrir(URL_RESUMEN);
        reservar().click();
        await asentar();
        expect(texto(el().querySelector('.resumen-viaje__error')!)).toContain(
          'Solo puedes reservar 2 más.',
        );
        expect(router().url.startsWith('/vuelos')).toBe(true);
      });

      it('cambiar la clase quita el error anterior', async () => {
        rol.set('CLIENTE');
        cotizar.mockRejectedValue(
          new HttpErrorResponse({
            status: 409,
            error: { codigo: 'CUPO_INSUFICIENTE', mensaje: 'Sin cupos.' },
          }),
        );
        await abrir(URL_RESUMEN);
        reservar().click();
        await asentar();
        expect(el().querySelector('.resumen-viaje__error')).not.toBeNull();
        radios('ida')[1].click();
        await asentar();
        expect(el().querySelector('.resumen-viaje__error')).toBeNull();
      });

      it('el cliente menor de edad no ve «Reservar» y ve el aviso', async () => {
        rol.set('CLIENTE');
        consultarBilletera.mockResolvedValue({ menorDeEdad: true, tarjetas: [] });
        await abrir(URL_RESUMEN);
        expect(botonQueDice('Reservar')).toBeUndefined();
        expect(texto()).toContain(
          'No puedes reservar con esta cuenta. Para reservar debes ser mayor de edad.',
        );
      });
    });

    it('con promoción muestra el costo tachado, el porcentaje y el precio final de cada clase', async () => {
      datos.promocion = 20;
      await abrir(URL_RESUMEN);
      for (const tarjeta of Array.from(el().querySelectorAll('app-resumen-viaje .vuelo'))) {
        expect(tarjeta.querySelectorAll('s').length).toBe(2);
        expect(texto(tarjeta.querySelector('.promo')!)).toContain('-20 %');
        expect(texto(tarjeta)).toContain('$160.000');
        expect(texto(tarjeta)).toContain('$320.000');
      }
    });

    it('«Cambiar regreso» vuelve al paso 2 con la ida; «Cambiar ida», al paso 1 sin elecciones', async () => {
      await abrir(URL_RESUMEN);
      boton('Cambiar regreso: vuelo 202')!.click();
      await asentar();
      expect(consulta()['vuelta']).toBeUndefined();
      expect(consulta()['ida']).toBe('101');
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de regreso');
    });

    it('«Cambiar ida» desde el resumen quita ida y vuelta', async () => {
      await abrir(URL_RESUMEN);
      boton('Cambiar ida: vuelo 101')!.click();
      await asentar();
      expect(consulta()['ida']).toBeUndefined();
      expect(consulta()['vuelta']).toBeUndefined();
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de ida');
    });

    it('con el regreso sin cupo avisa y vuelve al paso 2 con la ida elegida', async () => {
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

  describe('avisos por rol', () => {
    it('visitante: sin aviso de compra ni nota de búsquedas guardadas', async () => {
      await abrir(`/vuelos?${BASE}`);
      expect(texto()).not.toContain('Reservar y comprar llegan');
      expect(texto()).not.toContain('tus búsquedas se guardan');
      expect(texto()).not.toContain('Estás consultando como');
    });

    it('cliente: sin aviso de compra y con la nota de búsquedas guardadas', async () => {
      rol.set('CLIENTE');
      await abrir(`/vuelos?${BASE}`);
      expect(texto()).not.toContain('Reservar y comprar llegan');
      expect(texto()).toContain('Como cliente con sesión, tus búsquedas se guardan.');
    });

    it.each([
      ['ADMINISTRADOR', 'administrador'],
      ['ROOT', 'root'],
    ] as const)(
      '%s: aviso de solo consulta, mismos títulos y tarjetas solo con «Ver detalle»',
      async (r, nombre) => {
        rol.set(r);
        await abrir(`/vuelos?${BASE}`);
        expect(texto()).toContain(`Estás consultando como ${nombre}`);
        expect(texto()).toContain('sin acciones de compra ni guardado de búsquedas');
        expect(texto()).not.toContain('Reservar y comprar llegan');
        expect(texto()).not.toContain('tus búsquedas se guardan');
        expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de ida');
        expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
        expect(el().querySelector('button.tarjeta__accion')).toBeNull();
        expect(el().querySelectorAll('a.tarjeta__detalle').length).toBe(2);
      },
    );
  });

  describe('solo ida', () => {
    it('resumen de la búsqueda, «Elige tu vuelo» y tarjetas con «Elegir vuelo» y «Ver detalle», sin «Buscar regreso»', async () => {
      await abrir(`/vuelos?${SOLO}`);
      expect(el().querySelectorAll('h1').length).toBe(1);
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo');
      expect(texto(el().querySelector('h1')!)).not.toContain('ida');
      expect(texto(el().querySelector('.resumen-busqueda__texto')!)).toBe(
        `Solo ida · Bogotá → Medellín · Fecha ${I.dmy} · 2 pasajeros`,
      );
      expect(botonConTexto('Modificar búsqueda')).toBeDefined();
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
      expect(boton('Elegir vuelo: vuelo 101')).not.toBeNull();
      expect(boton('Elegir vuelo: vuelo 102')).not.toBeNull();
      expect(el().querySelectorAll('a.tarjeta__detalle').length).toBe(2);
      expect(texto()).not.toContain('Buscar regreso');
      expect(el().querySelector('form.buscador')).toBeNull();
    });

    it('consulta el día exacto con tipoViaje=SOLO_IDA, sin fechaRegreso ni tipo de vuelo, y nunca usa la búsqueda abierta', async () => {
      await abrir(`/vuelos?${SOLO}&clase=PRIMERA&pagina=2&orden=PRECIO_ASC&tipo=NACIONAL&codigo=7`);
      expect(llamadas()).toEqual([
        {
          tipoViaje: 'SOLO_IDA',
          origen: ID_BOG,
          destino: ID_MED,
          fechaDesde: I.iso,
          fechaHasta: I.iso,
          pasajeros: '2',
          clase: 'PRIMERA',
          orden: 'PRECIO_ASC',
          pagina: '2',
        },
      ]);
      expect(buscar).not.toHaveBeenCalled();
    });

    it('«Filtrar por» trae hora, precio, clase y duración, sin «Tipo de vuelo» ni «Código del vuelo»', async () => {
      await abrir(`/vuelos?${SOLO}`);
      expect(caja('Hora')).toBeDefined();
      expect(caja('Precio')).toBeDefined();
      expect(caja('Clase')).toBeDefined();
      expect(caja('Duración')).toBeDefined();
      expect(caja('Tipo')).toBeUndefined();
      expect(caja('Código')).toBeUndefined();
    });

    it('«Limpiar filtros» quita solo los filtros y la página; siguen el tipo, la ruta, la fecha y los pasajeros', async () => {
      await abrir(
        `/vuelos?${SOLO}&clase=PRIMERA&precioMaximo=1000&horaDesde=06:00&duracionMaxima=3&pagina=2&orden=PRECIO_ASC`,
      );
      el().querySelector<HTMLButtonElement>('.filtros__limpiar')!.click();
      await asentar();
      expect(consulta()).toEqual({
        viaje: 'SOLO_IDA',
        origen: ID_BOG,
        destino: ID_MED,
        fechaIda: I.iso,
        pasajeros: '2',
        orden: 'PRECIO_ASC',
      });
    });

    it('«Modificar búsqueda» abre el inicio con el tipo, la ruta, la fecha y los pasajeros, sin filtros', async () => {
      await abrir(`/vuelos?${SOLO}&clase=PRIMERA&orden=PRECIO_ASC`);
      botonConTexto('Modificar búsqueda')!.click();
      await asentar();
      expect(router().url.startsWith('/?')).toBe(true);
      expect(consulta()).toEqual({
        viaje: 'SOLO_IDA',
        origen: ID_BOG,
        destino: ID_MED,
        fechaIda: I.iso,
        pasajeros: '2',
      });
    });

    it('«Elegir vuelo» muestra el resumen del viaje con ese vuelo y conserva filtros y página en la URL', async () => {
      await abrir(`/vuelos?${SOLO}&clase=PRIMERA&pagina=2`);
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      expect(consulta()['ida']).toBe('101');
      expect(consulta()['clase']).toBe('PRIMERA');
      expect(consulta()['pagina']).toBe('2');
      expect(texto(el().querySelector('h1')!)).toContain('Resumen de tu viaje');
      expect(el().querySelectorAll('app-resumen-viaje .vuelo').length).toBe(1);
      expect(texto()).toContain('Vuelo 101');
      expect(boton('Cambiar vuelo: vuelo 101')).not.toBeNull();
      expect(boton('Cambiar ida: vuelo 101')).toBeNull();
      expect(texto()).not.toContain('Agregar regreso');
      expect(el().querySelectorAll('a.vuelo__detalle').length).toBe(1);
      expect(texto(el().querySelector('app-panel-tu-viaje')!)).toMatch(/2 pasajeros × \$[\d.]+/);
      expect(texto()).not.toContain('Reservar y comprar llegan');
      expect(el().querySelector('app-filtros-busqueda')).toBeNull();
      expect(el().querySelector('app-lista-resultados')).toBeNull();
    });

    it('Atrás desde el resumen vuelve a la lista con su página y sus filtros (elegir añade una entrada al historial)', async () => {
      await abrir(`/vuelos?${SOLO}&clase=PRIMERA&pagina=2`);
      const antes = router().url;
      const navegar = vi.spyOn(router(), 'navigate');
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      expect(navegar.mock.calls[0][1]?.replaceUrl).toBe(false);
      expect(consulta()['ida']).toBe('101');
      // Atrás deja la URL anterior: la pantalla la lee y vuelve a la lista.
      await router().navigateByUrl(antes);
      await asentar();
      expect(consulta()['ida']).toBeUndefined();
      expect(consulta()['clase']).toBe('PRIMERA');
      expect(consulta()['pagina']).toBe('2');
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo');
      expect(boton('Elegir vuelo: vuelo 101')).not.toBeNull();
    });

    it('«Cambiar vuelo» vuelve a la lista con sus filtros y su página', async () => {
      await abrir(`/vuelos?${SOLO}&clase=PRIMERA&pagina=2&ida=101`);
      boton('Cambiar vuelo: vuelo 101')!.click();
      await asentar();
      expect(consulta()['ida']).toBeUndefined();
      expect(consulta()['clase']).toBe('PRIMERA');
      expect(consulta()['pagina']).toBe('2');
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo');
    });

    it('el resumen comprueba solo el vuelo elegido: codigo, tamano=1 y el día exacto', async () => {
      await abrir(`/vuelos?${SOLO}&ida=101`);
      expect(llamadas()).toEqual([
        {
          tipoViaje: 'SOLO_IDA',
          origen: ID_BOG,
          destino: ID_MED,
          fechaDesde: I.iso,
          fechaHasta: I.iso,
          pasajeros: '2',
          codigo: '101',
          tamano: '1',
        },
      ]);
    });

    it('con promoción el resumen muestra el costo tachado, el porcentaje y el precio final', async () => {
      datos.promocion = 20;
      await abrir(`/vuelos?${SOLO}&ida=101`);
      const tarjeta = el().querySelector('app-resumen-viaje .vuelo')!;
      expect(tarjeta.querySelectorAll('s').length).toBe(2);
      expect(texto(tarjeta.querySelector('.promo')!)).toContain('-20 %');
      expect(texto(tarjeta)).toContain('$160.000');
    });

    it('sin vuelos y sin filtros, el vacío ofrece «Ver vuelos en otras fechas» y «Modificar búsqueda», y no dice «con estos filtros»', async () => {
      datos.idas = [];
      await abrir(`/vuelos?${SOLO}`);
      const vacio = el().querySelector('.vacio')!;
      expect(texto(vacio)).toContain('No encontramos vuelos para ese día');
      expect(texto(vacio)).not.toContain('con estos filtros');
      expect(texto(vacio)).toContain('Ver vuelos en otras fechas');
      expect(texto(vacio)).toContain('Modificar búsqueda');
      expect(texto(vacio)).not.toContain('Limpiar filtros');
    });

    it('con filtros el vacío dice «con estos filtros» y suma «Limpiar filtros»', async () => {
      datos.idas = [];
      await abrir(`/vuelos?${SOLO}&clase=PRIMERA`);
      const vacio = el().querySelector('.vacio')!;
      expect(texto(vacio)).toContain('No encontramos vuelos con estos filtros');
      expect(texto(vacio)).toContain('Ver vuelos en otras fechas');
      expect(texto(vacio)).toContain('Modificar búsqueda');
      expect(texto(vacio)).toContain('Limpiar filtros');
    });

    it('«Ver vuelos en otras fechas» abre el flujo 2 con origen, destino y pasajeros, sin fechas ni filtros', async () => {
      datos.idas = [];
      await abrir(`/vuelos?${SOLO}&clase=PRIMERA&horaDesde=06:00&orden=PRECIO_ASC&pagina=2`);
      botonConTexto('Ver vuelos en otras fechas')!.click();
      await asentar();
      expect(router().url.startsWith('/vuelos?')).toBe(true);
      expect(consulta()).toEqual({ origen: ID_BOG, destino: ID_MED, pasajeros: '2' });
      expect(el().querySelector('app-modo-viaje')).toBeNull();
    });

    it('también ofrece «Ver vuelos en otras fechas» en el paso 1 de ida y vuelta, con o sin filtros', async () => {
      datos.idas = [];
      await abrir(`/vuelos?${BASE}`);
      expect(texto(el().querySelector('.vacio')!)).toContain('Ver vuelos en otras fechas');
      expect(texto(el().querySelector('.vacio')!)).not.toContain('con estos filtros');
    });

    it('un vuelo elegido que ya no está disponible avisa y vuelve a la lista sin él', async () => {
      datos.idas = [102];
      await abrir(`/vuelos?${SOLO}&ida=101`);
      expect(texto()).toContain('El vuelo 101 ya no está disponible.');
      expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo');
      expect(consulta()['ida']).toBeUndefined();
      expect(boton('Elegir vuelo: vuelo 102')).not.toBeNull();
    });

    it('lo mismo con un vuelo que no es del día ni de la ruta (la comprobación no lo devuelve)', async () => {
      datos.idas = [];
      await abrir(`/vuelos?${SOLO}&ida=999`);
      expect(texto()).toContain('El vuelo 999 ya no está disponible.');
      expect(consulta()['ida']).toBeUndefined();
    });

    it('con la ida elegida, «ida» pasa a la ficha en el estado de la URL del resumen', async () => {
      await abrir(`/vuelos?${SOLO}&ida=101`);
      expect(el().querySelector<HTMLAnchorElement>('a.vuelo__detalle')!.getAttribute('href')).toBe(
        '/vuelos/101',
      );
    });

    it.each([
      ['ADMINISTRADOR', 'administrador'],
      ['ROOT', 'root'],
    ] as const)(
      '%s ve «Elige tu vuelo», el aviso de solo consulta y solo «Ver detalle»',
      async (r, nombre) => {
        rol.set(r);
        await abrir(`/vuelos?${SOLO}`);
        expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo');
        expect(texto()).toContain(`Estás consultando como ${nombre}`);
        expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
        expect(el().querySelector('button.tarjeta__accion')).toBeNull();
        expect(el().querySelectorAll('a.tarjeta__detalle').length).toBe(2);
      },
    );

    it.each(['ADMINISTRADOR', 'ROOT'] as const)(
      '%s con una URL de vuelo elegido ve la lista, sin resumen ni comprobaciones',
      async (r) => {
        rol.set(r);
        await abrir(`/vuelos?${SOLO}&ida=101`);
        expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo');
        expect(texto()).not.toContain('Resumen de tu viaje');
        expect(el().querySelector('app-resumen-viaje')).toBeNull();
        expect(el().querySelector('app-lista-resultados')).not.toBeNull();
        expect(llamadas().every((c) => c['codigo'] === undefined)).toBe(true);
        expect(llamadas().length).toBe(1);
      },
    );

    it.each(['ADMINISTRADOR', 'ROOT'] as const)(
      '%s con una URL de ida y vuelta con ida y vuelta ve la lista de la ida',
      async (r) => {
        rol.set(r);
        await abrir(`/vuelos?${BASE}&ida=101&vuelta=202`);
        expect(texto(el().querySelector('h1')!)).toContain('Elige tu vuelo de ida');
        expect(el().querySelector('app-resumen-viaje')).toBeNull();
        expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
        expect(el().querySelector('button.tarjeta__accion')).toBeNull();
        expect(llamadas().length).toBe(1);
      },
    );
  });

  describe('página que no existe', () => {
    /** Como el backend: las listas de página con `total` resultados; una página pasada de la última viene vacía. */
    function conTotal(total: number): void {
      consultar.mockImplementation((p: Record<string, string>) => {
        if (p['codigo'] !== undefined) {
          const lista = p['regresoDe'] === undefined ? datos.idas : datos.regresos;
          const elegidos = lista.filter((c) => c === Number(p['codigo']));
          return Promise.resolve(pagina(elegidos, elegidos.length));
        }
        const numero = Number(p['pagina'] ?? 1);
        const vacia = numero > Math.max(1, Math.ceil(total / 10));
        return Promise.resolve({
          ...pagina(vacia ? [] : p['regresoDe'] === undefined ? [101, 102] : [201, 202], total),
          pagina: numero,
        });
      });
    }

    it('la lista de ida pasa de la página 99 a la 3 y conserva filtros y orden', async () => {
      conTotal(26);
      await abrir(`/vuelos?${BASE}&orden=PRECIO_ASC&clase=PRIMERA&pagina=99`);
      expect(consulta()['pagina']).toBe('3');
      expect(consulta()['orden']).toBe('PRECIO_ASC');
      expect(consulta()['clase']).toBe('PRIMERA');
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
      expect(llamadas().filter((c) => c['pagina'] === '99').length).toBe(1);
    });

    it('la lista de solo ida vacía con pagina=5 quita la página', async () => {
      conTotal(0);
      await abrir(`/vuelos?${SOLO}&pagina=5`);
      expect(consulta()['pagina']).toBeUndefined();
      expect(llamadas().length).toBe(2);
    });

    it('una página válida no navega', async () => {
      conTotal(26);
      await abrir(`/vuelos?${BASE}&pagina=2`);
      expect(consulta()['pagina']).toBe('2');
      expect(llamadas().length).toBe(1);
    });

    it('el paso del regreso también se corrige, conservando la ida elegida', async () => {
      conTotal(26);
      await abrir(`/vuelos?${BASE}&ida=101&pagina=99`);
      expect(consulta()['pagina']).toBe('3');
      expect(consulta()['ida']).toBe('101');
    });

    it('no hay bucle: si la respuesta corregida vuelve vacía, llega como máximo a la página 1', async () => {
      consultar.mockImplementation(() => Promise.resolve({ ...pagina([], 0), pagina: 1 }));
      await abrir(`/vuelos?${BASE}&pagina=99`);
      expect(consulta()['pagina']).toBeUndefined();
      expect(llamadas().length).toBe(2);
    });
  });

  describe('foco al cambiar de paso', () => {
    const titulo = () => el().querySelector('h1');
    const enTitulo = () => document.activeElement === titulo();

    it('«Elegir vuelo» (solo ida) y «Cambiar vuelo» llevan el foco al h1 del estado nuevo', async () => {
      await abrir(`/vuelos?${SOLO}`);
      expect(titulo()?.getAttribute('tabindex')).toBe('-1');
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Resumen de tu viaje');
      expect(enTitulo()).toBe(true);
      (document.activeElement as HTMLElement).blur();
      boton('Cambiar vuelo: vuelo 101')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Elige tu vuelo');
      expect(enTitulo()).toBe(true);
    });

    it('«Elegir ida», «Elegir regreso», «Cambiar regreso» y «Cambiar ida» (ida y vuelta) también', async () => {
      await abrir(`/vuelos?${BASE}`);
      boton('Elegir ida: vuelo 101')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Elige tu vuelo de regreso');
      expect(enTitulo()).toBe(true);
      (document.activeElement as HTMLElement).blur();
      boton('Elegir regreso: vuelo 202')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Resumen de tu viaje');
      expect(enTitulo()).toBe(true);
      (document.activeElement as HTMLElement).blur();
      boton('Cambiar regreso: vuelo 202')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Elige tu vuelo de regreso');
      expect(enTitulo()).toBe(true);
      (document.activeElement as HTMLElement).blur();
      boton('Cambiar ida: vuelo 101')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Elige tu vuelo de ida');
      expect(enTitulo()).toBe(true);
    });

    it('aplicar un filtro o abrir la página directo no mueve el foco al h1', async () => {
      await abrir(`/vuelos?${SOLO}`);
      expect(enTitulo()).toBe(false);
      await aplicarEnCaja('Precio', '#filtro-precio-maximo', '500000');
      expect(enTitulo()).toBe(false);
    });
  });
  describe('bajar a los resultados al llegar desde el inicio', () => {
    let desplazar: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      desplazar = vi.fn();
      Element.prototype.scrollIntoView = desplazar as never;
    });

    async function abrirDesdeInicio(url: string): Promise<void> {
      harness = await RouterTestingHarness.create();
      await TestBed.inject(Router).navigateByUrl(url, { state: { irAResultados: true } });
      await asentar();
    }

    it('con el estado, baja una vez, enfoca el encabezado de resultados y limpia el estado', async () => {
      await abrirDesdeInicio(`/vuelos?${SOLO}`);
      expect(desplazar).toHaveBeenCalledTimes(1);
      expect(desplazar.mock.contexts[0]).toBe(el().querySelector('.resultados__cabecera'));
      expect(document.activeElement).toBe(el().querySelector('h2.solo-lectores'));
      expect(
        (TestBed.inject(Location).getState() as Record<string, unknown>)['irAResultados'],
      ).toBeUndefined();
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      expect(desplazar).toHaveBeenCalledTimes(1);
    });

    it('sin el estado no baja', async () => {
      await abrir(`/vuelos?${SOLO}`);
      expect(desplazar).not.toHaveBeenCalled();
    });

    it('con error de carga, baja al aviso, que es enfocable', async () => {
      consultar.mockRejectedValue(
        new HttpErrorResponse({
          status: 500,
          error: { codigo: 'ERROR', mensaje: 'Algo falló.', detalles: [] },
        }),
      );
      await abrirDesdeInicio(`/vuelos?${SOLO}`);
      const aviso = el().querySelector<HTMLElement>('.carga-error')!;
      expect(aviso.getAttribute('tabindex')).toBe('-1');
      expect(desplazar.mock.contexts[0]).toBe(aviso);
      expect(document.activeElement).toBe(aviso);
    });
  });
});
