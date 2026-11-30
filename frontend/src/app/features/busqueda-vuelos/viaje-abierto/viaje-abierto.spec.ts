import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, RouterLink } from '@angular/router';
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

function pagina(codigos: number[], promocion: number | null = null): PaginaBusqueda {
  return {
    elementos: codigos.map((c) => vuelo(c, promocion)),
    total: codigos.length,
    pagina: 1,
    tamano: 10,
  };
}

/** Flujo 2: ruta abierta y filtros de la lista (clase y precio) con 2 pasajeros. */
const LISTA = `origen=${ID_BOG}&destino=${ID_MED}&clase=PRIMERA&precioMaximo=500000&pasajeros=2`;

// Cada prueba monta la pantalla y encadena varias navegaciones: con toda la suite en paralelo supera
// los 5 s por defecto.
describe('ViajeAbierto (flujo 2, dentro de /vuelos)', { timeout: 20_000 }, () => {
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
  const boton = (nombre: string) =>
    el().querySelector<HTMLButtonElement>(`button[aria-label="${nombre}"]`);
  const botonConTexto = (t: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === t);
  const botonDelVacio = (t: string) =>
    Array.from(el().querySelectorAll('.vacio button')).find((b) => b.textContent?.trim() === t) as
      HTMLButtonElement | undefined;
  const titulo = () => el().querySelector('h1');
  const enTitulo = () => document.activeElement === titulo();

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
    buscar.mockImplementation((_c: unknown, _o: unknown, numero: number) =>
      // Pedir una página posterior a la 1 supone que existe: el total la cubre.
      Promise.resolve({ ...pagina(datos.idas), total: numero > 1 ? 100 : datos.idas.length }),
    );
    consultar.mockImplementation((p: Record<string, string>) => {
      const codigo = p['codigo'] === undefined ? null : Number(p['codigo']);
      if (p['elegido'] !== undefined) {
        const e = datos.idas.filter((c) => c === Number(p['elegido']));
        return Promise.resolve(pagina(e, datos.promocion));
      }
      const elegidos =
        codigo === null ? datos.regresos : datos.regresos.filter((c) => c === codigo);
      // Pedir una página posterior a la 1 supone que existe: el total la cubre.
      const total = Number(p['pagina'] ?? 1) > 1 ? 100 : elegidos.length;
      return Promise.resolve({ ...pagina(elegidos, datos.promocion), total });
    });
    rol.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'vuelos', component: BusquedaVuelos }]),
        { provide: BusquedaApiService, useValue: { consultar, buscar } },
        {
          provide: VuelosApiService,
          useValue: { ciudades: () => Promise.resolve(CIUDADES), ficha: vi.fn() },
        },
        { provide: SesionService, useValue: { rol } },
        {
          provide: BilleteraApiService,
          useValue: { consultar: () => Promise.resolve({ menorDeEdad: false, tarjetas: [] }) },
        },
        { provide: ReservasApiService, useValue: { cotizar: vi.fn() } },
      ],
    });
  });

  afterEach(() => harness?.fixture.destroy());

  describe('página del regreso que no existe', () => {
    /** Como el backend: la lista del regreso con `total` resultados; pasada la última, vacía. */
    function conTotal(total: number): void {
      consultar.mockImplementation((p: Record<string, string>) => {
        if (p['elegido'] !== undefined) {
          return Promise.resolve(pagina(datos.idas.filter((c) => c === Number(p['elegido']))));
        }
        if (p['codigo'] !== undefined) {
          return Promise.resolve(pagina(datos.regresos.filter((c) => c === Number(p['codigo']))));
        }
        const numero = Number(p['pagina'] ?? 1);
        const vacia = numero > Math.max(1, Math.ceil(total / 10));
        return Promise.resolve({
          ...pagina(vacia ? [] : datos.regresos),
          total,
          pagina: numero,
        });
      });
    }
    const pedidas = (numero: string) => llamadas().filter((c) => c['pagina'] === numero).length;

    it('rPagina=99 con 26 pasa a la 3 y conserva la ida y los filtros del regreso', async () => {
      conTotal(26);
      await abrir(`/vuelos?${LISTA}&ida=101&rClase=ECONOMICA&rPagina=99`);
      expect(consulta()['rPagina']).toBe('3');
      expect(consulta()['ida']).toBe('101');
      expect(consulta()['rClase']).toBe('ECONOMICA');
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBeGreaterThan(0);
      expect(pedidas('99')).toBe(1);
    });

    it('con el regreso vacío y rPagina=5 quita la página', async () => {
      conTotal(0);
      await abrir(`/vuelos?${LISTA}&ida=101&rPagina=5`);
      expect(consulta()['rPagina']).toBeUndefined();
      expect(consulta()['ida']).toBe('101');
    });

    it('una página válida no navega', async () => {
      conTotal(26);
      await abrir(`/vuelos?${LISTA}&ida=101&rPagina=2`);
      expect(consulta()['rPagina']).toBe('2');
      expect(pedidas('2')).toBe(1);
    });
  });

  describe('«Elegir vuelo» de la lista', () => {
    it('agrega `ida`, copia hora, precio, clase y duración a `r*` y conserva la lista', async () => {
      await abrir(
        `/vuelos?${LISTA}&tipo=NACIONAL&codigo=101&fechaDesde=${I.iso}&horaDesde=06:00&duracionMaxima=3&orden=PRECIO_ASC&pagina=2`,
      );
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      expect(consulta()).toEqual({
        origen: ID_BOG,
        destino: ID_MED,
        clase: 'PRIMERA',
        precioMaximo: '500000',
        pasajeros: '2',
        tipo: 'NACIONAL',
        codigo: '101',
        fechaDesde: I.iso,
        horaDesde: '06:00',
        duracionMaxima: '3',
        orden: 'PRECIO_ASC',
        pagina: '2',
        ida: '101',
        rHoraDesde: '06:00',
        rPrecioMaximo: '500000',
        rClase: 'PRIMERA',
        rDuracionMaxima: '3',
      });
    });

    it('«Tu vuelo elegido», la tarjeta con tres acciones, «¿También necesitas regreso?» y solo regresos, sin la fila de búsqueda', async () => {
      await abrir(`/vuelos?${LISTA}`);
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      expect(el().querySelectorAll('h1').length).toBe(1);
      expect(texto(titulo()!)).toContain('Tu vuelo elegido');
      expect(texto(el().querySelector('h2.viaje-abierto__subtitulo')!)).toBe(
        '¿También necesitas regreso?',
      );
      expect(el().querySelector('form.buscador')).toBeNull();
      const tarjetas = el().querySelectorAll('app-tarjeta-resultado');
      expect(tarjetas.length).toBe(3);
      expect(texto(tarjetas[0])).toContain('Vuelo 101');
      expect(boton('Cambiar ida: vuelo 101')).not.toBeNull();
      expect(boton('Continuar solo con ida: vuelo 101')).not.toBeNull();
      expect(tarjetas[0].querySelector('a.tarjeta__detalle')).not.toBeNull();
      expect(boton('Elegir regreso: vuelo 201')).not.toBeNull();
      expect(boton('Elegir regreso: vuelo 202')).not.toBeNull();
      expect(texto()).not.toContain('Buscar regreso');
      expect(el().querySelector('app-aviso-proxima-iteracion')).toBeNull();
      expect(texto()).not.toContain('Reservar y comprar llegan');
    });

    it('comprueba la ida con `elegido` y pide el regreso con `regresoDe` y los filtros copiados', async () => {
      await abrir(`/vuelos?${LISTA}&tipo=NACIONAL&codigo=101&fechaDesde=${I.iso}`);
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      expect(llamadas()).toContainEqual({ elegido: '101', pasajeros: '2' });
      expect(llamadas()).toContainEqual({
        regresoDe: '101',
        pasajeros: '2',
        clase: 'PRIMERA',
        precioMaximo: '500000',
      });
      // Ni el código, ni el rango, ni el tipo pasan al regreso.
      const regreso = llamadas().find((p) => p['regresoDe'] !== undefined)!;
      expect(Object.keys(regreso)).not.toEqual(
        expect.arrayContaining(['codigo', 'fechaDesde', 'tipo']),
      );
      expect(llamadas().some((p) => p['tipoViaje'] !== undefined)).toBe(false);
    });

    it('los filtros del paso son hora, precio, clase y duración, con los valores copiados', async () => {
      await abrir(`/vuelos?${LISTA}&tipo=NACIONAL&codigo=101`);
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      expect(caja('Hora')).toBeDefined();
      expect(caja('Precio')).toBeDefined();
      expect(caja('Clase')).toBeDefined();
      expect(caja('Duración')).toBeDefined();
      expect(caja('Tipo')).toBeUndefined();
      expect(caja('Código')).toBeUndefined();
      expect(texto(caja('Clase')!)).toContain('Clase: Primera');
      expect(texto(caja('Precio')!)).toContain('Precio: hasta $500.000');
    });

    it('«Cualquier origen»: el regreso sale del vuelo elegido, no de los criterios', async () => {
      await abrir('/vuelos?pasajeros=2');
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      expect(llamadas()).toContainEqual({ regresoDe: '101', pasajeros: '2' });
    });
  });

  describe('filtros propios del regreso', () => {
    it('cambiar un filtro del paso no toca los de la lista y «Cambiar ida» la devuelve intacta', async () => {
      await abrir(`/vuelos?${LISTA}&pagina=2`);
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      await aplicarEnCaja('Precio', '#filtro-precio-maximo', '300000');
      expect(consulta()['rPrecioMaximo']).toBe('300000');
      expect(consulta()['precioMaximo']).toBe('500000');
      boton('Cambiar ida: vuelo 101')!.click();
      await asentar();
      expect(consulta()).toEqual({
        origen: ID_BOG,
        destino: ID_MED,
        clase: 'PRIMERA',
        precioMaximo: '500000',
        pasajeros: '2',
        pagina: '2',
      });
      expect(texto(caja('Precio')!)).toContain('Precio: hasta $500.000');
      expect(buscar).toHaveBeenLastCalledWith(
        expect.objectContaining({ precioMaximo: 500000, clase: 'PRIMERA', pasajeros: 2 }),
        'SALIDA',
        2,
      );
    });

    it('el mínimo de la lista se copia a rPrecioMinimo, se manda al regreso y «Limpiar filtros» lo quita', async () => {
      await abrir(`/vuelos?${LISTA}&precioMinimo=100000`);
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      expect(consulta()).toMatchObject({ precioMinimo: '100000', rPrecioMinimo: '100000' });
      expect(llamadas().pop()).toMatchObject({ regresoDe: '101', precioMinimo: '100000' });
      expect(texto(caja('Precio')!)).toContain('Precio: $100.000 a $500.000');
      el().querySelector<HTMLButtonElement>('.filtros__limpiar')!.click();
      await asentar();
      expect(consulta()['rPrecioMinimo']).toBeUndefined();
      expect(consulta()['rPrecioMaximo']).toBeUndefined();
      expect(consulta()['precioMinimo']).toBe('100000');
    });

    it('un filtro aplicado en el paso vuelve a su página 1 y consulta el regreso otra vez', async () => {
      await abrir(`/vuelos?${LISTA}&ida=101&rPagina=3`);
      consultar.mockClear();
      await aplicarEnCaja('Precio', '#filtro-precio-maximo', '300000');
      expect(consulta()['rPagina']).toBeUndefined();
      expect(llamadas()).toContainEqual({
        regresoDe: '101',
        pasajeros: '2',
        precioMaximo: '300000',
      });
    });
  });

  describe('«Cambiar ida»', () => {
    it('quita `ida`, `r*`, `vuelta` y `soloIda`, y la lista vuelve con sus filtros y su página', async () => {
      await abrir(`/vuelos?${LISTA}&pagina=2&ida=101&rClase=ECONOMICA&rOrden=PRECIO_ASC&soloIda=1`);
      expect(texto(titulo()!)).toContain('Resumen de tu viaje');
      boton('Cambiar ida: vuelo 101')!.click();
      await asentar();
      expect(consulta()).toEqual({
        origen: ID_BOG,
        destino: ID_MED,
        clase: 'PRIMERA',
        precioMaximo: '500000',
        pasajeros: '2',
        pagina: '2',
      });
      expect(texto(titulo()!)).toContain('Un vuelo espera por ti');
      expect(el().querySelector('app-viaje-abierto')).toBeNull();
      expect(boton('Elegir vuelo: vuelo 101')).not.toBeNull();
    });
  });

  describe('sin vuelos de regreso', () => {
    it('muestra el vacío con «Continuar solo con ida» y «Cambiar ida»', async () => {
      datos.regresos = [];
      await abrir(`/vuelos?${LISTA}&ida=101`);
      expect(texto(el().querySelector('.vacio__titulo')!)).toBe(
        'No hay vuelos de regreso después de tu llegada',
      );
      expect(botonDelVacio('Continuar solo con ida')).toBeDefined();
      expect(botonDelVacio('Cambiar ida')).toBeDefined();
      expect(botonDelVacio('Limpiar filtros')).toBeUndefined();
    });

    it('con filtros del regreso no culpa a la ruta y ofrece «Limpiar filtros»', async () => {
      datos.regresos = [];
      await abrir(`/vuelos?${LISTA}&ida=101&rClase=PRIMERA`);
      expect(texto(el().querySelector('.vacio__titulo')!)).toBe(
        'No encontramos vuelos de regreso con estos filtros',
      );
      botonDelVacio('Limpiar filtros')!.click();
      await asentar();
      expect(consulta()['rClase']).toBeUndefined();
      expect(consulta()['ida']).toBe('101');
    });

    it('«Limpiar filtros» del panel del regreso borra solo los r*; conserva los de la lista, la ruta y los pasajeros', async () => {
      await abrir(
        `/vuelos?${LISTA}&ida=101&rClase=ECONOMICA&rPrecioMaximo=1000&rPagina=2&rOrden=PRECIO_ASC`,
      );
      el().querySelector<HTMLButtonElement>('.filtros__limpiar')!.click();
      await asentar();
      expect(consulta()).toEqual({
        origen: ID_BOG,
        destino: ID_MED,
        clase: 'PRIMERA',
        precioMaximo: '500000',
        pasajeros: '2',
        ida: '101',
        rOrden: 'PRECIO_ASC',
      });
    });

    it('«Continuar solo con ida» del vacío lleva al resumen', async () => {
      datos.regresos = [];
      await abrir(`/vuelos?${LISTA}&ida=101`);
      botonDelVacio('Continuar solo con ida')!.click();
      await asentar();
      expect(consulta()['soloIda']).toBe('1');
      expect(texto(titulo()!)).toContain('Resumen de tu viaje');
    });
  });

  describe('recargar o abrir desde una URL copiada', () => {
    it('muestra la misma ida, filtros, orden y página del regreso', async () => {
      await abrir(`/vuelos?${LISTA}&ida=101&rClase=ECONOMICA&rOrden=PRECIO_DESC&rPagina=2`);
      expect(texto(titulo()!)).toContain('Tu vuelo elegido');
      expect(texto(el().querySelector('app-tarjeta-resultado')!)).toContain('Vuelo 101');
      expect(texto(caja('Clase')!)).toContain('Clase: Económica');
      expect(llamadas()).toContainEqual({
        regresoDe: '101',
        pasajeros: '2',
        clase: 'ECONOMICA',
        orden: 'PRECIO_DESC',
        pagina: '2',
      });
    });

    it('con una ida que ya no sirve, avisa «El vuelo N ya no está disponible» en la lista', async () => {
      datos.idas = [102];
      await abrir(`/vuelos?${LISTA}&ida=101`);
      expect(el().querySelector('app-viaje-abierto')).toBeNull();
      expect(
        el().querySelector('app-aviso[role="alert"], .busqueda__aviso[role="alert"]'),
      ).not.toBeNull();
      expect(texto()).toContain('El vuelo 101 ya no está disponible.');
      expect(texto(titulo()!)).toContain('Un vuelo espera por ti');
      expect(consulta()['ida']).toBeUndefined();
      expect(consulta()['clase']).toBe('PRIMERA');
    });

    it('con una ida que no existe, la API responde 400 al regreso pero manda la comprobación: avisa, no muestra el error', async () => {
      consultar.mockImplementation((p: Record<string, string>) =>
        p['elegido'] !== undefined
          ? Promise.resolve(pagina([]))
          : Promise.reject(
              new HttpErrorResponse({
                status: 400,
                error: {
                  codigo: 'VALIDACION',
                  mensaje: 'Revisa los datos enviados.',
                  errores: [{ campo: 'regresoDe', mensaje: 'No encontramos el vuelo de ida.' }],
                },
              }),
            ),
      );
      await abrir(`/vuelos?${LISTA}&ida=99999`);
      expect(el().querySelector('app-viaje-abierto')).toBeNull();
      expect(texto()).toContain('El vuelo 99999 ya no está disponible.');
      expect(texto()).not.toContain('No encontramos el vuelo de ida.');
      expect(consulta()['ida']).toBeUndefined();
    });

    it('el aviso desaparece al buscar otra cosa', async () => {
      datos.idas = [102];
      await abrir(`/vuelos?${LISTA}&ida=101`);
      expect(texto()).toContain('El vuelo 101 ya no está disponible.');
      el().querySelector<HTMLButtonElement>('button.buscador__accion')!.click();
      await asentar();
      expect(texto()).not.toContain('ya no está disponible');
    });
  });

  describe('resumen', () => {
    it('«Continuar solo con ida» muestra una tarjeta con «Cambiar ida», «Agregar regreso» y «Ver detalle», los pasajeros y el aviso', async () => {
      await abrir(`/vuelos?${LISTA}&ida=101`);
      boton('Continuar solo con ida: vuelo 101')!.click();
      await asentar();
      expect(consulta()['soloIda']).toBe('1');
      expect(texto(titulo()!)).toContain('Resumen de tu viaje');
      expect(el().querySelectorAll('app-resumen-viaje .vuelo').length).toBe(1);
      expect(boton('Cambiar ida: vuelo 101')).not.toBeNull();
      expect(boton('Agregar regreso: vuelo 101')).not.toBeNull();
      expect(el().querySelector('a.vuelo__detalle')).not.toBeNull();
      expect(texto(el().querySelector('app-panel-tu-viaje')!)).toMatch(/2 pasajeros × \$[\d.]+/);
      expect(el().querySelectorAll('app-aviso-proxima-iteracion').length).toBe(0);
      // El resumen solo comprueba la ida.
      expect(llamadas().at(-1)).toEqual({ elegido: '101', pasajeros: '2' });
    });

    it('con ida y regreso elegidos muestra las dos tarjetas con «Cambiar ida» y «Cambiar regreso»', async () => {
      await abrir(`/vuelos?${LISTA}&ida=101`);
      boton('Elegir regreso: vuelo 202')!.click();
      await asentar();
      expect(consulta()['vuelta']).toBe('202');
      expect(texto(titulo()!)).toContain('Resumen de tu viaje');
      expect(el().querySelectorAll('app-resumen-viaje .vuelo').length).toBe(2);
      expect(boton('Cambiar ida: vuelo 101')).not.toBeNull();
      expect(boton('Cambiar regreso: vuelo 202')).not.toBeNull();
      expect(botonConTexto('Agregar regreso')).toBeUndefined();
      expect(llamadas()).toContainEqual({
        regresoDe: '101',
        codigo: '202',
        pasajeros: '2',
        tamano: '1',
      });
    });

    it('un vuelo con promoción muestra el costo tachado, el porcentaje y el precio final', async () => {
      datos.promocion = 20;
      await abrir(`/vuelos?${LISTA}&ida=101&soloIda=1`);
      const t = texto(el().querySelector('app-resumen-viaje .vuelo')!);
      expect(t).toContain('20');
      expect(
        el().querySelector('app-resumen-viaje .vuelo s, app-resumen-viaje .vuelo del'),
      ).not.toBeNull();
      expect(t).toContain('160.000');
    });

    it('un regreso elegido que ya no sirve avisa y vuelve al paso de regreso con la ida', async () => {
      datos.regresos = [201];
      await abrir(`/vuelos?${LISTA}&ida=101&vuelta=202`);
      expect(texto()).toContain('El vuelo 202 ya no está disponible.');
      expect(texto(titulo()!)).toContain('Tu vuelo elegido');
      expect(consulta()['vuelta']).toBeUndefined();
      expect(consulta()['ida']).toBe('101');
      expect(boton('Elegir regreso: vuelo 201')).not.toBeNull();
    });

    it('una ida que ya no sirve en el resumen vuelve a la lista con aviso', async () => {
      datos.idas = [];
      await abrir(`/vuelos?${LISTA}&ida=101&soloIda=1`);
      expect(texto()).toContain('El vuelo 101 ya no está disponible.');
      expect(texto(titulo()!)).toContain('Un vuelo espera por ti');
      expect(consulta()['soloIda']).toBeUndefined();
    });

    it('«Agregar regreso» vuelve al paso de regreso con sus filtros; «Cambiar ida» a la lista', async () => {
      await abrir(`/vuelos?${LISTA}&ida=101&rClase=ECONOMICA&soloIda=1`);
      boton('Agregar regreso: vuelo 101')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Tu vuelo elegido');
      expect(consulta()['soloIda']).toBeUndefined();
      expect(consulta()['rClase']).toBe('ECONOMICA');
      expect(texto(caja('Clase')!)).toContain('Clase: Económica');
    });

    it('«Cambiar regreso» vuelve al paso de regreso con la ida elegida', async () => {
      await abrir(`/vuelos?${LISTA}&ida=101&vuelta=202`);
      boton('Cambiar regreso: vuelo 202')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Tu vuelo elegido');
      expect(consulta()['ida']).toBe('101');
      expect(consulta()['vuelta']).toBeUndefined();
    });

    it('con `vuelta`, `soloIda` se ignora y se ven las dos tarjetas', async () => {
      await abrir(`/vuelos?${LISTA}&ida=101&vuelta=201&soloIda=1`);
      expect(el().querySelectorAll('app-resumen-viaje .vuelo').length).toBe(2);
    });
  });

  describe('«Ver detalle» y el volver de la ficha', () => {
    it('cada tarjeta pasa en el estado la URL con `ida` y los filtros del regreso', async () => {
      await abrir(`/vuelos?${LISTA}&ida=101&rClase=ECONOMICA`);
      const enlaces = harness.fixture.debugElement.queryAll(By.css('a.tarjeta__detalle'));
      expect(enlaces.length).toBe(3);
      for (const e of enlaces) {
        const { volverA } = e.injector.get(RouterLink).state as { volverA: string };
        const url = new URL(volverA, 'http://x');
        expect(url.pathname).toBe('/vuelos');
        expect(url.searchParams.get('ida')).toBe('101');
        expect(url.searchParams.get('rClase')).toBe('ECONOMICA');
        expect(url.searchParams.get('clase')).toBe('PRIMERA');
      }
    });
  });

  describe('roles', () => {
    it.each(['ADMINISTRADOR', 'ROOT'] as const)(
      '%s con una URL con vuelo elegido ve la lista, sin «Elegir vuelo», paso de regreso ni resumen',
      async (r) => {
        rol.set(r);
        await abrir(`/vuelos?${LISTA}&ida=101&vuelta=202`);
        expect(el().querySelector('app-viaje-abierto')).toBeNull();
        expect(texto(titulo()!)).toContain('Un vuelo espera por ti');
        expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
        expect(el().querySelector('button.tarjeta__accion')).toBeNull();
        expect(el().querySelector('a.tarjeta__detalle')).not.toBeNull();
        expect(llamadas()).toEqual([]);
        expect(texto()).toContain('Estás consultando como');
      },
    );

    it.each([null, 'CLIENTE'] as const)(
      'el rol %s elige hasta el resumen sin que se pida sesión',
      async (r) => {
        rol.set(r);
        await abrir(`/vuelos?${LISTA}`);
        boton('Elegir vuelo: vuelo 101')!.click();
        await asentar();
        boton('Continuar solo con ida: vuelo 101')!.click();
        await asentar();
        expect(texto(titulo()!)).toContain('Resumen de tu viaje');
        expect(router().url).toContain('/vuelos');
      },
    );
  });

  describe('error de red', () => {
    it('muestra el error con «Reintentar» y reintenta', async () => {
      consultar.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      await abrir(`/vuelos?${LISTA}&ida=101`);
      expect(el().querySelector('.carga-error [role="alert"]')?.textContent).toContain(
        'No hay conexión con el servidor.',
      );
      el().querySelector<HTMLButtonElement>('.carga-error button')!.click();
      await asentar();
      expect(el().querySelector('.carga-error')).toBeNull();
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(3);
    });
  });

  describe('foco al cambiar de estado', () => {
    it('«Elegir vuelo», «Continuar solo con ida», «Agregar regreso» y «Elegir regreso» llevan el foco al h1', async () => {
      await abrir(`/vuelos?${LISTA}`);
      expect(titulo()?.getAttribute('tabindex')).toBe('-1');
      boton('Elegir vuelo: vuelo 101')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Tu vuelo elegido');
      expect(enTitulo()).toBe(true);
      (document.activeElement as HTMLElement).blur();
      boton('Continuar solo con ida: vuelo 101')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Resumen de tu viaje');
      expect(enTitulo()).toBe(true);
      (document.activeElement as HTMLElement).blur();
      boton('Agregar regreso: vuelo 101')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Tu vuelo elegido');
      expect(enTitulo()).toBe(true);
      (document.activeElement as HTMLElement).blur();
      boton('Elegir regreso: vuelo 201')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Resumen de tu viaje');
      expect(enTitulo()).toBe(true);
      (document.activeElement as HTMLElement).blur();
      boton('Cambiar regreso: vuelo 201')!.click();
      await asentar();
      expect(enTitulo()).toBe(true);
    });

    it('«Cambiar ida» lleva el foco al h1 de la lista', async () => {
      await abrir(`/vuelos?${LISTA}&ida=101`);
      (document.activeElement as HTMLElement).blur();
      boton('Cambiar ida: vuelo 101')!.click();
      await asentar();
      expect(texto(titulo()!)).toContain('Un vuelo espera por ti');
      expect(enTitulo()).toBe(true);
    });

    it('aplicar un filtro o abrir la URL directo no mueve el foco al h1', async () => {
      await abrir(`/vuelos?${LISTA}&ida=101`);
      expect(enTitulo()).toBe(false);
      await aplicarEnCaja('Precio', '#filtro-precio-maximo', '300000');
      expect(enTitulo()).toBe(false);
    });
  });
});
