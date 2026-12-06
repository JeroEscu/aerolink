import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, RouterLink } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { BilleteraApiService } from '../../core/billetera/billetera-api.service';
import { ReservasApiService } from '../../core/reservas/reservas-api.service';
import { CRITERIOS_VACIOS, PaginaBusqueda, ResultadoBusqueda } from '../../core/modelos/busqueda';
import { Ciudad, FichaVuelo } from '../../core/modelos/vuelo';
import { TipoUsuario } from '../../core/modelos/usuario';
import { VueloRecomendado } from '../../core/modelos/recomendacion';
import { RecomendacionesApiService } from '../../core/recomendaciones/recomendaciones-api.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { BusquedaApiService } from '../../core/vuelos/busqueda-api.service';
import { SelectorRuta } from '../../compartido/selector-ruta/selector-ruta';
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

function resultado(codigo: number): ResultadoBusqueda {
  return {
    codigo,
    tipo: 'NACIONAL',
    origen: 'Bogotá',
    destino: 'Medellín',
    salida: hora(F1.dmy, '14:20', 'Bogotá'),
    llegada: hora(F1.dmy, '15:10', 'Medellín'),
    duracionMinutos: 50,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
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

function recomendado(codigo: number): VueloRecomendado {
  return {
    codigo,
    tipo: 'NACIONAL',
    origen: 'Pereira',
    destino: 'Cartagena',
    salida: hora(F1.dmy, '08:15', 'Pereira'),
    claseDesde: 'ECONOMICA',
    costoDesde: 285000,
    promocion: null,
    precioDesde: 285000,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
  };
}

describe('BusquedaVuelos', () => {
  const seccion = vi.fn();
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

  const desde = () => el().querySelector<HTMLInputElement>('#busqueda-fecha-desde')!;
  const hasta = () => el().querySelector<HTMLInputElement>('#busqueda-fecha-hasta')!;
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
    seccion.mockReset();
    seccion.mockResolvedValue({ aviso: false, vuelos: [] });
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
        { provide: RecomendacionesApiService, useValue: { seccion } },
        {
          provide: BilleteraApiService,
          useValue: { consultar: () => Promise.resolve({ menorDeEdad: false, tarjetas: [] }) },
        },
        { provide: ReservasApiService, useValue: { cotizar: vi.fn() } },
      ],
    });
  });

  afterEach(() => {
    harness?.fixture.destroy();
  });

  describe('sin criterios', () => {
    it('sin aviso de compra, «Un vuelo espera por ti», «Salen desde/hasta», la nota, 1 pasajero y los próximos vuelos por salida', async () => {
      await abrir('/vuelos');
      expect(buscar).toHaveBeenCalledWith(CRITERIOS_VACIOS, 'SALIDA', 1);
      expect(texto()).not.toContain('Reservar y comprar llegan');
      expect(el().querySelectorAll('h1').length).toBe(1);
      expect(texto(el().querySelector('h1')!).trim()).toBe('flight Un vuelo espera por ti');
      expect(texto(el().querySelector('label[for="busqueda-fecha-desde"]')!)).toBe('Salen desde');
      expect(texto(el().querySelector('label[for="busqueda-fecha-hasta"]')!)).toBe('Salen hasta');
      expect(texto()).toContain('Muestra los vuelos que salen entre estas dos fechas');
      expect(texto()).not.toContain('Fecha desde');
      expect(el().querySelector('.pasajeros output')?.textContent).toBe('1');
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
      expect(texto(el().querySelector('.resultados__conteo')!)).toBe('Mostrando 1–10 de 23 vuelos');
      expect(texto()).not.toContain(
        'Las horas de salida están en la zona de la ciudad de origen y las de llegada, en la del destino.',
      );
    });

    it('con pocos resultados muestra «N vuelos encontrados»', async () => {
      buscar.mockResolvedValue(pagina([1, 2, 3, 4, 5, 6]));
      await abrir('/vuelos');
      expect(texto(el().querySelector('.resultados__conteo')!)).toBe('6 vuelos encontrados');
    });
  });

  describe('«Elegir vuelo» y sin «Buscar regreso»', () => {
    it('están los seis filtros y «Cualquier origen/destino» sigue disponible', async () => {
      await abrir('/vuelos');
      for (const c of ['Hora', 'Precio', 'Clase', 'Tipo', 'Duración', 'Código']) {
        expect(caja(c)).toBeDefined();
      }
      const selector = harness.fixture.debugElement.query(By.directive(SelectorRuta));
      expect(selector.componentInstance.conCualquiera()).toBe(true);
    });

    it('cada tarjeta trae «Elegir vuelo» y «Ver detalle», y no «Buscar regreso»', async () => {
      await abrir('/vuelos');
      for (const codigo of [1008, 1011]) {
        expect(
          el().querySelector(`button[aria-label="Elegir vuelo: vuelo ${codigo}"]`),
        ).not.toBeNull();
        expect(
          el().querySelector(`a[aria-label="Ver detalle del vuelo ${codigo}"]`),
        ).not.toBeNull();
      }
      expect(texto()).not.toContain('Buscar regreso');
    });

    it('el botón «Buscar vuelos» comparte la fila con una etiqueta vacía que lo alinea con las cajas', async () => {
      await abrir('/vuelos');
      const enviar = el().querySelector('.buscador__enviar')!;
      expect(enviar.querySelector('.campo__etiqueta--vacia')).not.toBeNull();
      expect(enviar.querySelector('button.buscador__accion')).not.toBeNull();
    });
  });

  describe('filtros', () => {
    it('«Aplicar» muestra el valor con «×», vuelve a la página 1 y lo refleja en la URL', async () => {
      await abrir('/vuelos?pagina=3');
      expect(buscar).toHaveBeenLastCalledWith(CRITERIOS_VACIOS, 'SALIDA', 3);
      await aplicarEnCaja('Precio', '#filtro-precio-maximo', '500000');
      expect(consulta()).toEqual({ precioMaximo: '500000' });
      expect(buscar).toHaveBeenLastCalledWith(
        { ...CRITERIOS_VACIOS, precioMaximo: 500000 },
        'SALIDA',
        1,
      );
      expect(texto(caja('Precio'))).toContain('Precio: hasta $500.000');
      expect(caja('Precio').querySelector('.filtro__quitar')).not.toBeNull();
    });

    it('el rango de precios se aplica, se resume y se refleja en la URL', async () => {
      await abrir('/vuelos');
      await aplicarEnCaja('Precio', '#filtro-precio-minimo', '100000');
      expect(consulta()).toEqual({ precioMinimo: '100000' });
      expect(texto(caja('Precio'))).toContain('Precio: desde $100.000');
      await aplicarEnCaja('Precio', '#filtro-precio-maximo', '500000');
      expect(consulta()).toEqual({ precioMinimo: '100000', precioMaximo: '500000' });
      expect(buscar).toHaveBeenLastCalledWith(
        { ...CRITERIOS_VACIOS, precioMinimo: 100000, precioMaximo: 500000 },
        'SALIDA',
        1,
      );
      expect(texto(caja('Precio'))).toContain('Precio: $100.000 a $500.000');
    });

    it('con el mínimo mayor que el máximo muestra el error y no cambia la búsqueda', async () => {
      await abrir('/vuelos?precioMaximo=100000');
      const llamadas = buscar.mock.calls.length;
      await aplicarEnCaja('Precio', '#filtro-precio-minimo', '200000');
      expect(document.body.textContent).toContain(
        'El precio mínimo no puede ser mayor que el máximo.',
      );
      expect(consulta()).toEqual({ precioMaximo: '100000' });
      expect(buscar.mock.calls.length).toBe(llamadas);
    });

    it('el estado vacío invita a ampliar el rango de precios', async () => {
      buscar.mockResolvedValue(pagina([]));
      await abrir('/vuelos?precioMinimo=100000');
      expect(texto()).toContain('amplía el rango de precios');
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

  describe('sin resultados y «Limpiar filtros»', () => {
    it('«Limpiar filtros» del estado vacío quita solo los filtros; conserva ruta, fechas, pasajeros y orden, y vuelve a la página 1', async () => {
      buscar.mockResolvedValue(pagina([]));
      await abrir(
        `/vuelos?origen=${ID_BOG}&destino=${ID_MED}&fechaDesde=${F3.iso}&fechaHasta=${F4.iso}&precioMinimo=500&precioMaximo=1000&clase=PRIMERA&tipo=NACIONAL&horaDesde=06:00&duracionMaxima=3&codigo=1009&pasajeros=3&orden=PRECIO_ASC&pagina=3`,
      );
      expect(texto()).toContain('No encontramos vuelos con estos filtros');
      expect(texto(el().querySelector('.resultados__conteo')!)).toBe('0 vuelos encontrados');
      el().querySelector<HTMLButtonElement>('.vacio button')!.click();
      await asentar();
      expect(consulta()).toEqual({
        origen: ID_BOG,
        destino: ID_MED,
        fechaDesde: F3.iso,
        fechaHasta: F4.iso,
        pasajeros: '3',
        orden: 'PRECIO_ASC',
      });
      expect(buscar).toHaveBeenLastCalledWith(
        {
          ...CRITERIOS_VACIOS,
          origen: ID_BOG,
          destino: ID_MED,
          fechaDesde: F3.iso,
          fechaHasta: F4.iso,
          pasajeros: 3,
        },
        'PRECIO_ASC',
        1,
      );
      expect(desde().value).toBe(F3.dmy);
      expect(hasta().value).toBe(F4.dmy);
      expect(el().querySelector('.pasajeros output')?.textContent).toBe('3');
      expect(caja('Precio').querySelector('.filtro__quitar')).toBeNull();
    });

    it('«Limpiar filtros» del panel de filtros hace lo mismo', async () => {
      await abrir(
        `/vuelos?origen=${ID_BOG}&fechaDesde=${F3.iso}&precioMinimo=500&precioMaximo=1000&codigo=1009&pasajeros=2&pagina=2`,
      );
      el().querySelector<HTMLButtonElement>('.filtros__limpiar')!.click();
      await asentar();
      expect(consulta()).toEqual({ origen: ID_BOG, fechaDesde: F3.iso, pasajeros: '2' });
    });
  });

  describe('la URL manda', () => {
    it('el formulario y los resultados coinciden con los criterios de la URL', async () => {
      await abrir(
        `/vuelos?origen=${ID_BOG}&destino=${ID_MED}&fechaDesde=${F3.iso}&fechaHasta=${F4.iso}&pasajeros=2&clase=PRIMERA&tipo=NACIONAL&horaDesde=06:00&horaHasta=12:00&duracionMaxima=3&codigo=1009&precioMaximo=500000`,
      );
      expect(texto(el().querySelector('h1')!)).toContain('Un vuelo espera por ti');
      expect(el().querySelector<HTMLInputElement>('#busqueda-fecha-desde')!.value).toBe(F3.dmy);
      expect(el().querySelector<HTMLInputElement>('#busqueda-fecha-hasta')!.value).toBe(F4.dmy);
      expect(el().querySelector('.pasajeros output')?.textContent).toBe('2');
      expect(texto(caja('Hora'))).toContain('Hora: 06:00–12:00');
      expect(texto(caja('Precio'))).toContain('Precio: hasta $500.000');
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
          precioMinimo: null,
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

    describe('carga y desplazamiento al buscar', () => {
      const boton = () => el().querySelector<HTMLButtonElement>('button.buscador__accion')!;
      const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
      let desplazar: ReturnType<typeof vi.fn>;

      beforeEach(() => {
        desplazar = vi.fn();
        Element.prototype.scrollIntoView = desplazar as never;
      });

      it('el botón dice «Buscando…» y se deshabilita al menos 500 ms; luego baja a los resultados y enfoca su encabezado', async () => {
        await abrir('/vuelos');
        boton().click();
        await asentar();
        expect(boton().disabled).toBe(true);
        expect(boton().getAttribute('aria-busy')).toBe('true');
        expect(texto(boton())).toContain('Buscando…');
        expect(boton().querySelector('mat-spinner')).not.toBeNull();
        expect(desplazar).not.toHaveBeenCalled();
        await esperar(600);
        harness.detectChanges();
        await asentar();
        expect(boton().disabled).toBe(false);
        expect(texto(boton())).toContain('Buscar vuelos');
        expect(desplazar).toHaveBeenCalledTimes(1);
        expect(desplazar.mock.contexts[0]).toBe(el().querySelector('.resultados__cabecera'));
        expect(document.activeElement).toBe(el().querySelector('h2.solo-lectores'));
      });

      it('espera hasta la respuesta si esta tarda más de 500 ms', async () => {
        await abrir('/vuelos');
        let responder!: (p: PaginaBusqueda) => void;
        buscar.mockReturnValue(new Promise<PaginaBusqueda>((r) => (responder = r)));
        boton().click();
        await asentar();
        await esperar(600);
        harness.detectChanges();
        expect(boton().disabled).toBe(true);
        expect(desplazar).not.toHaveBeenCalled();
        responder(pagina([1008]));
        await esperar(20);
        await asentar();
        expect(boton().disabled).toBe(false);
        expect(desplazar).toHaveBeenCalledTimes(1);
      });

      it('con la misma URL consulta otra vez', async () => {
        await abrir('/vuelos');
        buscar.mockClear();
        boton().click();
        await asentar();
        expect(buscar).toHaveBeenCalledTimes(1);
        await esperar(600);
        await asentar();
        expect(desplazar).toHaveBeenCalledTimes(1);
      });

      it('si la búsqueda falla, baja al aviso de error', async () => {
        await abrir('/vuelos');
        buscar.mockRejectedValue(
          new HttpErrorResponse({
            status: 500,
            error: { codigo: 'ERROR', mensaje: 'Algo falló.', detalles: [] },
          }),
        );
        boton().click();
        await asentar();
        await esperar(600);
        await asentar();
        const aviso = el().querySelector<HTMLElement>('.carga-error')!;
        expect(desplazar.mock.contexts[0]).toBe(aviso);
        expect(document.activeElement).toBe(aviso);
      });

      it('con fechas inválidas no hay carga', async () => {
        await abrir('/vuelos');
        buscar.mockClear();
        desde().value = '01/01/2000';
        desde().dispatchEvent(new Event('input'));
        boton().click();
        await asentar();
        expect(boton().disabled).toBe(false);
        expect(texto(boton())).not.toContain('Buscando…');
        expect(buscar).not.toHaveBeenCalled();
      });

      it('al llegar desde el inicio con el estado, baja una sola vez y limpia el estado', async () => {
        harness = await RouterTestingHarness.create();
        await TestBed.inject(Router).navigateByUrl('/vuelos?origen=' + ID_BOG, {
          state: { irAResultados: true },
        });
        await asentar();
        expect(desplazar).toHaveBeenCalledTimes(1);
        expect(document.activeElement).toBe(el().querySelector('h2.solo-lectores'));
        expect(
          (TestBed.inject(Location).getState() as Record<string, unknown>)['irAResultados'],
        ).toBeUndefined();
      });

      it('sin el estado del inicio no baja', async () => {
        await abrir('/vuelos');
        expect(desplazar).not.toHaveBeenCalled();
      });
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

  describe('fechas por calendario', () => {
    const borrar = (c: string) =>
      el().querySelector<HTMLButtonElement>(`button[aria-label="Borrar la fecha ${c}"]`);

    it('los campos de fecha son de solo lectura y Enter no envía el formulario', async () => {
      await abrir('/vuelos');
      buscar.mockClear();
      expect(desde().readOnly).toBe(true);
      expect(hasta().readOnly).toBe(true);
      // un campo de solo lectura no sugiere que se pueda escribir.
      expect(desde().hasAttribute('placeholder')).toBe(false);
      expect(hasta().hasAttribute('placeholder')).toBe(false);
      desde().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await asentar();
      expect(buscar).not.toHaveBeenCalled();
    });

    it('«Borrar la fecha» solo aparece con fecha y vacía solo esa fecha', async () => {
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
      // el error de rango lleva icono y texto (DESIGN.md §9).
      const error = el().querySelector('mat-error');
      expect(error?.querySelector('mat-icon')?.textContent?.trim()).toBe('error');
      expect(error?.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('«La fecha final no puede ser anterior a la inicial» también lleva icono', async () => {
      await abrir(`/vuelos?fechaDesde=${F3.iso}`);
      hasta().value = F5.dmy;
      hasta().dispatchEvent(new Event('input'));
      el().querySelector<HTMLButtonElement>('button.buscador__accion')!.click();
      await asentar();
      const error = el().querySelector('mat-error');
      expect(error?.textContent).toContain('La fecha final no puede ser anterior a la inicial.');
      expect(error?.querySelector('mat-icon')?.textContent?.trim()).toBe('error');
    });

    it('con un marcador viejo se muestra el error del backend; al corregir la fecha desaparece', async () => {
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
      desde().value = F3.dmy;
      desde().dispatchEvent(new Event('input'));
      el().querySelector<HTMLButtonElement>('button.buscador__accion')!.click();
      await asentar();
      expect(consulta()).toEqual({ fechaDesde: F3.iso });
      expect(el().querySelector('.carga-error')).toBeNull();
    });
  });

  describe('orden', () => {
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

  describe('volver desde la ficha', () => {
    it('cada «Ver detalle» pasa en el estado la URL con criterios, orden y página', async () => {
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

  describe('flujo 1 (modo viaje)', () => {
    it('con viaje=IDA_Y_VUELTA muestra el modo viaje y no usa la búsqueda abierta', async () => {
      await abrir(
        `/vuelos?viaje=IDA_Y_VUELTA&origen=${ID_BOG}&destino=${ID_MED}&fechaIda=${F1.iso}&fechaRegreso=${F2.iso}`,
      );
      expect(el().querySelector('app-modo-viaje')).not.toBeNull();
      expect(el().querySelector('form.buscador')).toBeNull();
      expect(buscar).not.toHaveBeenCalled();
      expect(consultar).toHaveBeenCalled();
      expect(fichaApi).not.toHaveBeenCalled();
    });

    it('con viaje=SOLO_IDA también muestra el modo viaje', async () => {
      await abrir(`/vuelos?viaje=SOLO_IDA&origen=${ID_BOG}&destino=${ID_MED}&fechaIda=${F1.iso}`);
      expect(el().querySelector('app-modo-viaje')).not.toBeNull();
      expect(el().querySelector('form.buscador')).toBeNull();
      expect(buscar).not.toHaveBeenCalled();
    });

    it('sin ese parámetro sigue siendo la búsqueda abierta (flujo 2)', async () => {
      await abrir('/vuelos');
      expect(el().querySelector('app-modo-viaje')).toBeNull();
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

  describe('página que no existe', () => {
    /** Responde como el backend: página vacía si la pedida pasa de la última. */
    function conTotal(total: number): void {
      buscar.mockImplementation((_c: unknown, _o: unknown, numero: number) =>
        Promise.resolve(
          numero > Math.max(1, Math.ceil(total / 10))
            ? { elementos: [], total, pagina: numero, tamano: 10 }
            : pagina([1008, 1011], total, numero),
        ),
      );
    }

    it('pagina=99 con 26 resultados pasa a la 3, conserva criterios y orden y no pinta un contador imposible', async () => {
      conTotal(26);
      await abrir('/vuelos?clase=PRIMERA&orden=PRECIO_ASC&pagina=99');
      expect(consulta()).toEqual({ clase: 'PRIMERA', orden: 'PRECIO_ASC', pagina: '3' });
      expect(texto()).not.toContain('de 26 · 99');
      expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
      expect(buscar).toHaveBeenCalledTimes(2);
    });

    it('con la lista vacía y pagina=5 quita la página', async () => {
      conTotal(0);
      await abrir('/vuelos?clase=PRIMERA&pagina=5');
      expect(consulta()).toEqual({ clase: 'PRIMERA' });
      expect(buscar).toHaveBeenCalledTimes(2);
    });

    it('con una página válida no navega', async () => {
      conTotal(26);
      await abrir('/vuelos?clase=PRIMERA&pagina=2');
      expect(consulta()).toEqual({ clase: 'PRIMERA', pagina: '2' });
      expect(buscar).toHaveBeenCalledTimes(1);
    });

    it('la corrección reemplaza la entrada del historial: Atrás no vuelve a la página inexistente', async () => {
      conTotal(26);
      await abrir('/vuelos?clase=PRIMERA');
      await router().navigateByUrl('/vuelos?clase=PRIMERA&pagina=99');
      await asentar();
      expect(consulta()['pagina']).toBe('3');
      const historial = TestBed.inject(Location);
      historial.back();
      await asentar();
      expect(router().url).not.toContain('pagina=99');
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

  describe('avisos por rol', () => {
    it('visitante: sin aviso de compra ni nota de búsquedas guardadas', async () => {
      await abrir('/vuelos');
      expect(texto()).not.toContain('Reservar y comprar llegan');
      expect(texto()).not.toContain('tus búsquedas se guardan');
      expect(texto()).not.toContain('Estás consultando como');
    });

    it('cliente: sin aviso de compra y con la nota de búsquedas guardadas', async () => {
      rol.set('CLIENTE');
      await abrir('/vuelos');
      expect(texto()).not.toContain('Reservar y comprar llegan');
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
      expect(el().querySelector('app-tarjeta-resultado button.tarjeta__regreso')).toBeNull();
      expect(el().querySelector('app-tarjeta-resultado button.tarjeta__accion')).toBeNull();
    });

    it('root ve el mismo aviso de solo consulta', async () => {
      rol.set('ROOT');
      await abrir('/vuelos');
      expect(texto()).toContain('Estás consultando como root');
      expect(texto()).not.toContain('Reservar y comprar llegan');
    });
  });

  describe('recomendaciones (HU-27, HU27-V2)', () => {
    const seis = [1, 2, 3, 4, 5, 6].map((n) => recomendado(1000 + n));
    const avisoEl = () => el().querySelector('app-aviso-recomendaciones');
    const seccionEl = () => el().querySelector('section.recomendados');
    const despues = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

    describe('sin ningún parámetro', () => {
      it('con aviso: aviso de nuevas bajo el título y antes del buscador, y la sección de 3 entre las notas y los resultados', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: true, vuelos: seis });
        await abrir('/vuelos');
        expect(seccion).toHaveBeenCalledTimes(1);
        const aviso = avisoEl()!;
        expect(aviso.textContent).toContain('¡Tienes recomendaciones nuevas!');
        expect(aviso.querySelector('a')?.getAttribute('href')).toBe('/recomendaciones');
        expect(despues(el().querySelector('h1')!, aviso)).toBe(true);
        expect(despues(aviso, el().querySelector('form.buscador')!)).toBe(true);

        const sec = seccionEl()!;
        expect(texto(sec.querySelector('h2')!).trim()).toBe('Recomendado para ti');
        const tarjetas = Array.from(sec.querySelectorAll('app-tarjeta-recomendacion'));
        expect(tarjetas.length).toBe(3);
        expect(texto(tarjetas[0])).toContain('Vuelo 1001');
        expect(texto(tarjetas[1])).toContain('Vuelo 1002');
        expect(texto(tarjetas[2])).toContain('Vuelo 1003');
        const verTodas = sec.querySelector('a.enlace-flecha')!;
        expect(texto(verTodas)).toContain('Ver todas');
        expect(verTodas.getAttribute('href')).toBe('/recomendaciones');
        expect(despues(el().querySelector('app-filtros-busqueda')!, sec)).toBe(true);
        expect(despues(sec, el().querySelector('app-lista-resultados')!)).toBe(true);
      });

      it('las tarjetas pasan esta búsqueda como origen de la ficha', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: false, vuelos: seis });
        await abrir('/vuelos');
        const enlace = harness.fixture.debugElement.query(By.css('app-tarjeta-recomendacion a'));
        expect(enlace.injector.get(RouterLink).state).toEqual({ volverA: '/vuelos' });
      });

      it('«Ver todas» y el aviso pasan esta búsqueda como origen de «Volver» en las recomendaciones', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: true, vuelos: seis });
        await abrir('/vuelos');
        const estadoDe = (selector: string) =>
          harness.fixture.debugElement.query(By.css(selector)).injector.get(RouterLink).state;
        expect(estadoDe('a.enlace-flecha')).toEqual({ volverA: '/vuelos' });
        expect(estadoDe('app-aviso-recomendaciones a')).toEqual({ volverA: '/vuelos' });

        await router().navigateByUrl('/vuelos?clase=PRIMERA&pagina=2');
        await asentar();
        expect(estadoDe('app-aviso-recomendaciones a')).toEqual({
          volverA: '/vuelos?clase=PRIMERA&pagina=2',
        });
      });

      it('sin aviso (ya vista) pero con vuelos: solo la sección, y nunca el aviso de revisar', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: false, vuelos: seis });
        await abrir('/vuelos');
        expect(avisoEl()).toBeNull();
        expect(seccionEl()).not.toBeNull();
        expect(texto()).not.toContain('Revisa las recomendaciones hechas para ti');
      });

      it('sin vuelos válidos no aparece ni la sección ni ningún aviso', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: false, vuelos: [] });
        await abrir('/vuelos');
        expect(seccion).toHaveBeenCalledTimes(1);
        expect(seccionEl()).toBeNull();
        expect(avisoEl()).toBeNull();
      });

      it('si la consulta falla no se muestra nada y la búsqueda funciona', async () => {
        rol.set('CLIENTE');
        seccion.mockRejectedValue(new HttpErrorResponse({ status: 500 }));
        await abrir('/vuelos');
        expect(seccionEl()).toBeNull();
        expect(avisoEl()).toBeNull();
        expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
      });

      it('con 2 vuelos recomendados muestra los 2', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: false, vuelos: seis.slice(0, 2) });
        await abrir('/vuelos');
        expect(seccionEl()!.querySelectorAll('app-tarjeta-recomendacion').length).toBe(2);
      });
    });

    describe('con al menos un parámetro', () => {
      it('con recomendaciones nuevas: solo el aviso de nuevas y nada de la sección', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: true, vuelos: seis });
        await abrir('/vuelos?pasajeros=2');
        expect(seccion).toHaveBeenCalledTimes(1);
        expect(el().querySelectorAll('app-aviso-recomendaciones').length).toBe(1);
        expect(avisoEl()!.textContent).toContain('¡Tienes recomendaciones nuevas!');
        expect(seccionEl()).toBeNull();
        expect(el().querySelector('app-tarjeta-recomendacion')).toBeNull();
        expect(texto()).not.toContain('Revisa las recomendaciones hechas para ti');
      });

      it('sin nuevas pero con recomendaciones válidas: solo «Revisa las recomendaciones hechas para ti», hacia /recomendaciones', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: false, vuelos: seis });
        await abrir(`/vuelos?origen=${ID_BOG}&pasajeros=3`);
        expect(el().querySelectorAll('app-aviso-recomendaciones').length).toBe(1);
        expect(avisoEl()!.textContent).toContain('Revisa las recomendaciones hechas para ti');
        expect(avisoEl()!.textContent).not.toContain('¡Tienes recomendaciones nuevas!');
        expect(avisoEl()!.querySelector('a')?.getAttribute('href')).toBe('/recomendaciones');
        expect(seccionEl()).toBeNull();
        expect(despues(el().querySelector('h1')!, avisoEl()!)).toBe(true);
      });

      it('sin recomendaciones válidas no aparece ningún aviso', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: false, vuelos: [] });
        await abrir('/vuelos?pasajeros=2');
        expect(seccion).toHaveBeenCalledTimes(1);
        expect(avisoEl()).toBeNull();
        expect(seccionEl()).toBeNull();
      });

      it('cambiar entre con y sin parámetros ajusta la vista sin volver a pedir la sección', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: false, vuelos: seis });
        await abrir('/vuelos');
        expect(seccionEl()).not.toBeNull();
        expect(avisoEl()).toBeNull();

        await router().navigateByUrl('/vuelos?clase=PRIMERA');
        await asentar();
        expect(seccionEl()).toBeNull();
        expect(avisoEl()!.textContent).toContain('Revisa las recomendaciones hechas para ti');

        await router().navigateByUrl('/vuelos?clase=PRIMERA&pagina=2');
        await asentar();
        expect(avisoEl()).not.toBeNull();

        await router().navigateByUrl('/vuelos');
        await asentar();
        expect(seccionEl()).not.toBeNull();
        expect(avisoEl()).toBeNull();

        expect(buscar.mock.calls.length).toBeGreaterThan(1);
        expect(seccion).toHaveBeenCalledTimes(1);
      });

      it('con recomendación nueva hay un solo aviso, también al pasar de sin a con parámetros', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: true, vuelos: seis });
        await abrir('/vuelos');
        expect(avisoEl()!.textContent).toContain('¡Tienes recomendaciones nuevas!');
        expect(seccionEl()).not.toBeNull();
        await router().navigateByUrl('/vuelos?pasajeros=2');
        await asentar();
        expect(el().querySelectorAll('app-aviso-recomendaciones').length).toBe(1);
        expect(avisoEl()!.textContent).toContain('¡Tienes recomendaciones nuevas!');
        expect(seccionEl()).toBeNull();
        expect(seccion).toHaveBeenCalledTimes(1);
      });
    });

    describe('flujo 1 (modo viaje)', () => {
      const urlLista = `/vuelos?viaje=SOLO_IDA&origen=${ID_BOG}&destino=${ID_MED}&fechaIda=${F1.iso}`;

      it('en el paso de la lista: solo el aviso de nuevas, sin sección, y se pide una vez', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: true, vuelos: seis });
        await abrir(urlLista);
        expect(seccion).toHaveBeenCalledTimes(1);
        expect(el().querySelectorAll('app-aviso-recomendaciones').length).toBe(1);
        expect(avisoEl()!.textContent).toContain('¡Tienes recomendaciones nuevas!');
        expect(seccionEl()).toBeNull();
      });

      it('en el paso de la lista, sin nuevas y con recomendaciones: «Revisa las recomendaciones…»', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: false, vuelos: seis });
        await abrir(urlLista);
        expect(avisoEl()!.textContent).toContain('Revisa las recomendaciones hechas para ti');
        expect(seccionEl()).toBeNull();
      });

      it('sin recomendaciones válidas no hay aviso', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: false, vuelos: [] });
        await abrir(urlLista);
        expect(avisoEl()).toBeNull();
      });

      it('en el resumen del viaje no se muestra', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: true, vuelos: seis });
        await abrir(`${urlLista}&ida=1008`);
        expect(el().querySelector('app-resumen-viaje')).not.toBeNull();
        expect(avisoEl()).toBeNull();
        expect(seccionEl()).toBeNull();
      });
    });

    describe('flujo 2 con ida elegida', () => {
      it('en el paso de regreso: un solo aviso (nuevas o «Revisa…»), sin sección, y se pide una vez', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: true, vuelos: seis });
        await abrir('/vuelos?ida=1005');
        expect(el().querySelector('app-viaje-abierto')).not.toBeNull();
        expect(seccion).toHaveBeenCalledTimes(1);
        expect(el().querySelectorAll('app-aviso-recomendaciones').length).toBe(1);
        expect(avisoEl()!.textContent).toContain('¡Tienes recomendaciones nuevas!');
        expect(seccionEl()).toBeNull();
      });

      it('sin nuevas y con recomendaciones: «Revisa las recomendaciones…»', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: false, vuelos: seis });
        await abrir('/vuelos?ida=1005');
        expect(avisoEl()!.textContent).toContain('Revisa las recomendaciones hechas para ti');
      });

      it('sin recomendaciones válidas no hay aviso', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: false, vuelos: [] });
        await abrir('/vuelos?ida=1005');
        expect(avisoEl()).toBeNull();
      });

      it('en el resumen final (con solo ida) no se muestra', async () => {
        rol.set('CLIENTE');
        seccion.mockResolvedValue({ aviso: true, vuelos: seis });
        await abrir('/vuelos?ida=1005&soloIda=1');
        expect(avisoEl()).toBeNull();
        expect(seccionEl()).toBeNull();
      });
    });

    it.each(['ADMINISTRADOR', 'ROOT', null] as const)('%s no la pide ni la ve', async (r) => {
      rol.set(r);
      seccion.mockResolvedValue({ aviso: true, vuelos: seis });
      await abrir('/vuelos');
      await router().navigateByUrl('/vuelos?pasajeros=2');
      await asentar();
      expect(seccion).not.toHaveBeenCalled();
      expect(avisoEl()).toBeNull();
      expect(seccionEl()).toBeNull();
    });
  });

  describe('URL vieja con ?regreso=', () => {
    it('se muestra el flujo 2 con el resto de criterios, sin aviso de regreso y sin el parámetro', async () => {
      await abrir('/vuelos?regreso=1005&clase=PRIMERA&pasajeros=2');
      expect(consulta()).toEqual({ clase: 'PRIMERA', pasajeros: '2' });
      expect(buscar).toHaveBeenLastCalledWith(
        { ...CRITERIOS_VACIOS, clase: 'PRIMERA', pasajeros: 2 },
        'SALIDA',
        1,
      );
      expect(fichaApi).not.toHaveBeenCalled();
      expect(texto()).not.toContain('regreso del vuelo');
      expect(el().querySelector('app-aviso[role="alert"]')).toBeNull();
    });

    it('un código raro o un vuelo que no existe tampoco avisan: el parámetro se descarta', async () => {
      await abrir('/vuelos?regreso=abc&tipo=NACIONAL');
      expect(consulta()).toEqual({ tipo: 'NACIONAL' });
      expect(el().querySelector('app-aviso[role="alert"]')).toBeNull();
      expect(el().querySelector('.carga-error')).toBeNull();
    });
  });
});
