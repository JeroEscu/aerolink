import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
  RouterLink,
} from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ResultadoFuerzaMayor } from '../../core/modelos/fuerza-mayor';
import { PromocionCreada } from '../../core/modelos/promocion';
import {
  FichaVuelo as Ficha,
  HoraVuelo,
  ModoEdicion,
  VueloEdicion,
} from '../../core/modelos/vuelo';
import { TipoUsuario } from '../../core/modelos/usuario';
import { SesionService } from '../../core/sesion/sesion.service';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';
import { DialogoCancelarVuelo } from '../vuelos-admin/dialogo-cancelar-vuelo/dialogo-cancelar-vuelo';
import { DialogoCrearPromocion } from '../vuelos-admin/dialogo-crear-promocion/dialogo-crear-promocion';
import { DialogoFuerzaMayor } from '../vuelos-admin/dialogo-fuerza-mayor/dialogo-fuerza-mayor';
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

const vueloEdicion = (modo: ModoEdicion): VueloEdicion => ({
  codigo: 1009,
  estado: 'PROGRAMADO',
  tipo: 'INTERNACIONAL',
  idOrigen: 'c-bog',
  origen: 'Bogotá',
  idDestino: 'c-mia',
  destino: 'Miami',
  fecha: '2026-11-05',
  hora: '06:50',
  salida: hora('05/11/2026', '06:50', 'Bogotá'),
  llegada: hora('05/11/2026', '10:25', 'Miami'),
  duracionMinutos: 215,
  costoEconomica: 1290000,
  costoPrimera: 3100000,
  imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
  tieneImagen: false,
  imagenPredeterminadaUrl: 'http://localhost:3000/predeterminadas/ciudades/miami.png',
  version: 7,
  modo,
});

describe('FichaVuelo', () => {
  let fixture: ComponentFixture<FichaVuelo>;
  const ficha = vi.fn();
  const obtenerParaEditar = vi.fn();
  const abrirDialogo = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  async function abrir(
    respuesta: Ficha | HttpErrorResponse,
    estado: unknown = null,
    rol: TipoUsuario | null = null,
    acciones: VueloEdicion | HttpErrorResponse = vueloEdicion('LECTURA'),
  ) {
    ficha.mockReset();
    obtenerParaEditar.mockReset();
    if (acciones instanceof HttpErrorResponse) {
      obtenerParaEditar.mockRejectedValue(acciones);
    } else {
      obtenerParaEditar.mockResolvedValue(acciones);
    }
    if (respuesta instanceof HttpErrorResponse) {
      ficha.mockRejectedValue(respuesta);
    } else {
      ficha.mockResolvedValue(respuesta);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: VuelosApiService, useValue: { ficha, obtenerParaEditar } },
        { provide: MatDialog, useValue: { open: abrirDialogo } },
        { provide: Location, useValue: { getState: () => estado } },
        { provide: SesionService, useValue: { rol: signal(rol) } },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ codigo: '1009' })) },
        },
      ],
    });
    fixture = TestBed.createComponent(FichaVuelo);
    await asentar();
  }

  async function asentar() {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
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

  describe('acciones del administrador', () => {
    const botones = () =>
      Array.from(el().querySelectorAll<HTMLButtonElement>('.ficha__accion button'));
    const textos = () => botones().map((b) => (b.textContent ?? '').replace(/\s+/g, ' ').trim());
    const boton = (t: string) => botones().find((b) => b.textContent?.includes(t));
    const dialogoCierra = (valor: unknown) =>
      abrirDialogo.mockReturnValue({ afterClosed: () => of(valor) });

    beforeEach(() => abrirDialogo.mockReset());

    it.each([
      ['DATOS', ['edit Editar', 'sell Crear promoción', 'block Cancelar']],
      ['CON_VENTAS', ['sell Crear promoción', 'block Cancelar por fuerza mayor']],
      ['LECTURA', []],
    ] as [ModoEdicion, string[]][])(
      'modo %s muestra los botones que le tocan',
      async (modo, esperado) => {
        await abrir(programado, null, 'ADMINISTRADOR', vueloEdicion(modo));
        expect(obtenerParaEditar).toHaveBeenCalledWith('1009');
        expect(textos()).toEqual(esperado);
        expect(el().querySelector('.ficha__accion a')).toBeNull();
      },
    );

    it('«Cancelar» y «Cancelar por fuerza mayor» son de peligro; los demás, secundarios', async () => {
      await abrir(programado, null, 'ADMINISTRADOR', vueloEdicion('DATOS'));
      expect(boton('Editar')?.classList).toContain('mat-mdc-outlined-button');
      expect(boton('Editar')?.classList).not.toContain('ficha__peligro');
      expect(boton('Crear promoción')?.classList).not.toContain('ficha__peligro');
      expect(boton('Cancelar')?.classList).toContain('ficha__peligro');
      TestBed.resetTestingModule();
      await abrir(programado, null, 'ADMINISTRADOR', vueloEdicion('CON_VENTAS'));
      expect(boton('Cancelar por fuerza mayor')?.classList).toContain('ficha__peligro');
    });

    it('los botones llevan el código en su nombre accesible', async () => {
      await abrir(programado, null, 'ADMINISTRADOR', vueloEdicion('DATOS'));
      expect(botones().map((b) => b.getAttribute('aria-label'))).toEqual([
        'Editar vuelo 1009',
        'Crear promoción del vuelo 1009',
        'Cancelar vuelo 1009',
      ]);
      TestBed.resetTestingModule();
      await abrir(programado, null, 'ADMINISTRADOR', vueloEdicion('CON_VENTAS'));
      expect(botones().map((b) => b.getAttribute('aria-label'))).toEqual([
        'Crear promoción del vuelo 1009',
        'Cancelar por fuerza mayor el vuelo 1009',
      ]);
    });

    it('un vuelo cancelado o realizado no muestra botones', async () => {
      await abrir(
        { ...programado, estado: 'CANCELADO', clases: null, visible: false },
        null,
        'ADMINISTRADOR',
        vueloEdicion('LECTURA'),
      );
      expect(botones()).toEqual([]);
      expect(el().querySelector('.ficha__accion')).toBeNull();
    });

    it.each([
      ['visitante', null],
      ['cliente', 'CLIENTE' as TipoUsuario],
    ])('%s: no se pide la consulta del administrador y sigue «Elegir vuelo»', async (_n, rol) => {
      await abrir(programado, null, rol);
      expect(obtenerParaEditar).not.toHaveBeenCalled();
      expect(botones()).toEqual([]);
      expect(el().querySelector('.ficha__accion a')?.textContent).toContain('Elegir vuelo');
    });

    it('root: no se pide la consulta y no hay botones', async () => {
      await abrir(programado, null, 'ROOT', vueloEdicion('DATOS'));
      expect(obtenerParaEditar).not.toHaveBeenCalled();
      expect(el().querySelector('.ficha__accion')).toBeNull();
    });

    it('«Cancelar» abre el diálogo con el vuelo; al confirmar recarga y avisa con el foco en el aviso', async () => {
      await abrir(programado, null, 'ADMINISTRADOR', vueloEdicion('DATOS'));
      dialogoCierra({ codigo: 1009, estado: 'CANCELADO', version: 8, promocionesDesactivadas: 1 });
      boton('Cancelar')?.click();
      expect(abrirDialogo).toHaveBeenCalledWith(
        DialogoCancelarVuelo,
        expect.objectContaining({ data: { fila: vueloEdicion('DATOS') } }),
      );
      await asentar();
      expect(ficha).toHaveBeenCalledTimes(2);
      const aviso = el().querySelector<HTMLElement>('.resultado');
      expect(aviso?.querySelector('app-aviso.aviso--exito')).not.toBeNull();
      expect(aviso?.textContent?.replace(/\s+/g, ' ')).toContain('Vuelo 1009 cancelado.');
      expect(aviso?.textContent).toContain('sus promociones quedaron desactivadas');
      expect(document.activeElement).toBe(aviso);
    });

    it('«Cancelar por fuerza mayor» abre su diálogo; al confirmar recarga y avisa', async () => {
      await abrir(programado, null, 'ADMINISTRADOR', vueloEdicion('CON_VENTAS'));
      const resultado = {
        codigo: 1009,
        estado: 'CANCELADO',
        version: 8,
        motivo: 'x',
        tituloNoticia: 'x',
        sinVentana: false,
        compradoresAvisados: 2,
        reservasPendientes: 2,
        reservasReembolsadas: 0,
        tiquetesReembolsados: 0,
        totalReembolsado: '0',
        reservasSinPagarCanceladas: 1,
        promocionesDesactivadas: 0,
      } satisfies ResultadoFuerzaMayor;
      dialogoCierra(resultado);
      boton('Cancelar por fuerza mayor')?.click();
      expect(abrirDialogo.mock.calls[0][0]).toBe(DialogoFuerzaMayor);
      await asentar();
      expect(ficha).toHaveBeenCalledTimes(2);
      const texto = el().querySelector('.resultado')?.textContent?.replace(/\s+/g, ' ');
      expect(texto).toContain('Vuelo 1009 cancelado por fuerza mayor.');
      expect(texto).toContain('Avisamos a 2 compradores');
    });

    it('«recargar» vuelve a cargar la ficha sin aviso', async () => {
      await abrir(programado, null, 'ADMINISTRADOR', vueloEdicion('DATOS'));
      dialogoCierra('recargar');
      boton('Cancelar')?.click();
      await asentar();
      expect(ficha).toHaveBeenCalledTimes(2);
      expect(obtenerParaEditar).toHaveBeenCalledTimes(2);
      expect(el().querySelector('.resultado')).toBeNull();
    });

    it('cerrar el diálogo sin resultado no recarga ni avisa', async () => {
      await abrir(programado, null, 'ADMINISTRADOR', vueloEdicion('DATOS'));
      dialogoCierra(undefined);
      boton('Cancelar')?.click();
      await asentar();
      expect(ficha).toHaveBeenCalledTimes(1);
      expect(el().querySelector('.resultado')).toBeNull();
    });

    it('«Crear promoción» creada: recarga, avisa y no navega', async () => {
      await abrir(programado, null, 'ADMINISTRADOR', vueloEdicion('DATOS'));
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate');
      dialogoCierra({ id: 'p1', codigo: 1009, porcentaje: 15, aplica: true } as PromocionCreada);
      boton('Crear promoción')?.click();
      expect(abrirDialogo.mock.calls[0][0]).toBe(DialogoCrearPromocion);
      expect(abrirDialogo.mock.calls[0][1]).toEqual(
        expect.objectContaining({ data: { codigo: 1009 } }),
      );
      await asentar();
      expect(ficha).toHaveBeenCalledTimes(2);
      expect(navegar).not.toHaveBeenCalled();
      const aviso = el().querySelector<HTMLElement>('.resultado');
      expect(aviso?.querySelector('app-aviso.aviso--exito')).not.toBeNull();
      expect(aviso?.textContent?.replace(/\s+/g, ' ')).toContain(
        'Promoción creada: el vuelo 1009 tiene un descuento del 15 %.',
      );
      expect(document.activeElement).toBe(aviso);
    });

    it('cerrar «Crear promoción» sin crear no recarga', async () => {
      await abrir(programado, null, 'ADMINISTRADOR', vueloEdicion('DATOS'));
      dialogoCierra(undefined);
      boton('Crear promoción')?.click();
      await asentar();
      expect(ficha).toHaveBeenCalledTimes(1);
      expect(el().querySelector('.resultado')).toBeNull();
    });

    it('«Editar» abre la edición con la ficha y su origen como estado de vuelta', async () => {
      await abrir(
        programado,
        { volverA: '/admin/vuelos?pagina=2' },
        'ADMINISTRADOR',
        vueloEdicion('DATOS'),
      );
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      boton('Editar')?.click();
      expect(navegar).toHaveBeenCalledWith(['/admin/vuelos/1009/editar'], {
        state: { volverA: '/vuelos/1009', volverFicha: '/admin/vuelos?pagina=2' },
      });
    });

    it('si falla la consulta de acciones, la ficha se ve sin botones y se puede reintentar', async () => {
      await abrir(programado, null, 'ADMINISTRADOR', new HttpErrorResponse({ status: 500 }));
      expect(el().querySelector('h1')?.textContent).toContain('Vuelo 1009');
      expect(botones()).toEqual([]);
      expect(el().querySelector('.carga-error [role="alert"]')?.textContent).toContain(
        'No pudimos cargar las acciones del vuelo.',
      );
      obtenerParaEditar.mockResolvedValue(vueloEdicion('DATOS'));
      el().querySelector<HTMLButtonElement>('.carga-error button')?.click();
      await asentar();
      expect(el().querySelector('.carga-error')).toBeNull();
      expect(textos()).toHaveLength(3);
      expect(ficha).toHaveBeenCalledTimes(1);
    });
  });
});
