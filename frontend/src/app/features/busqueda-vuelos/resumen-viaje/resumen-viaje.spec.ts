import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, RouterLink } from '@angular/router';
import { ResultadoBusqueda } from '../../../core/modelos/busqueda';
import { ModoResumen, ResumenViaje } from './resumen-viaje';

const hora = (fecha: string, h: string, ciudad: string) => ({
  instante: '2026-11-21T04:45:00.000Z',
  fecha,
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

function vuelo(codigo: number, ida = true, promocion: number | null = null): ResultadoBusqueda {
  return {
    codigo,
    tipo: 'NACIONAL',
    origen: ida ? 'Bogotá' : 'Medellín',
    destino: ida ? 'Medellín' : 'Bogotá',
    salida: hora('01/12/2026', '07:00', ida ? 'Bogotá' : 'Medellín'),
    llegada: hora('01/12/2026', '08:00', ida ? 'Medellín' : 'Bogotá'),
    duracionMinutos: 60,
    imagenUrl: 'http://localhost:3000/recursos/vuelo-por-defecto.svg',
    promocion,
    clases: {
      ECONOMICA: { costo: 200000, precio: promocion === null ? 200000 : 160000, cupos: 20 },
      PRIMERA: { costo: 400000, precio: promocion === null ? 400000 : 320000, cupos: 5 },
    },
  };
}

describe('ResumenViaje (B6, plan §4.3)', () => {
  let fixture: ComponentFixture<ResumenViaje>;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ');
  const boton = (nombre: string) =>
    el().querySelector<HTMLButtonElement>(`button[aria-label="${nombre}"]`);
  const botones = () =>
    Array.from(el().querySelectorAll('button')).map((b) => b.getAttribute('aria-label'));
  const detalles = () =>
    Array.from(el().querySelectorAll('a.tarjeta__detalle')).map((a) =>
      a.getAttribute('aria-label'),
    );

  const salidas = { vuelo: 0, ida: 0, regreso: 0, agregar: 0 };

  async function crear(
    opciones: {
      ida?: ResultadoBusqueda;
      vuelta?: ResultadoBusqueda | null;
      pasajeros?: number;
      modo?: ModoResumen;
    } = {},
  ): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(ResumenViaje);
    fixture.componentRef.setInput('ida', opciones.ida ?? vuelo(101));
    fixture.componentRef.setInput('vuelta', opciones.vuelta ?? null);
    fixture.componentRef.setInput('pasajeros', opciones.pasajeros ?? 2);
    fixture.componentRef.setInput('modo', opciones.modo ?? 'SOLO_IDA');
    const c = fixture.componentInstance;
    c.cambiarVuelo.subscribe(() => salidas.vuelo++);
    c.cambiarIda.subscribe(() => salidas.ida++);
    c.cambiarRegreso.subscribe(() => salidas.regreso++);
    c.agregarRegreso.subscribe(() => salidas.agregar++);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    salidas.vuelo = salidas.ida = salidas.regreso = salidas.agregar = 0;
  });

  it('solo ida (flujo 1): una tarjeta con «Cambiar vuelo» y «Ver detalle», y los pasajeros', async () => {
    await crear({ modo: 'SOLO_IDA' });
    expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(1);
    expect(texto()).toContain('Vuelo 101');
    expect(texto()).toContain('Económica · 20 cupos');
    expect(texto()).toContain('Primera clase · 5 cupos');
    expect(botones()).toEqual(['Cambiar vuelo: vuelo 101']);
    expect(detalles()).toEqual(['Ver detalle del vuelo 101']);
    expect(texto(el().querySelector('.resumen-viaje__pasajeros')!).trim()).toBe('Pasajeros: 2');
    expect(texto()).not.toContain('Agregar regreso');
    expect(texto()).not.toContain('Cambiar ida');
    boton('Cambiar vuelo: vuelo 101')!.click();
    expect(salidas).toEqual({ vuelo: 1, ida: 0, regreso: 0, agregar: 0 });
  });

  it('flujo 2 con un vuelo: «Cambiar ida», «Agregar regreso» y «Ver detalle»', async () => {
    await crear({ modo: 'IDA_ABIERTA', pasajeros: 1 });
    expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(1);
    expect(botones()).toEqual(['Cambiar ida: vuelo 101', 'Agregar regreso: vuelo 101']);
    expect(detalles()).toEqual(['Ver detalle del vuelo 101']);
    expect(texto(el().querySelector('.resumen-viaje__pasajeros')!).trim()).toBe('Pasajeros: 1');
    boton('Cambiar ida: vuelo 101')!.click();
    boton('Agregar regreso: vuelo 101')!.click();
    expect(salidas).toEqual({ vuelo: 0, ida: 1, regreso: 0, agregar: 1 });
  });

  it('dos vuelos: «Cambiar ida» y «Cambiar regreso», y a cada uno su «Ver detalle»', async () => {
    await crear({ vuelta: vuelo(202, false), modo: 'IDA_ABIERTA' });
    expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
    expect(texto()).toContain('Vuelo 101');
    expect(texto()).toContain('Vuelo 202');
    expect(botones()).toEqual(['Cambiar ida: vuelo 101', 'Cambiar regreso: vuelo 202']);
    expect(detalles()).toEqual(['Ver detalle del vuelo 101', 'Ver detalle del vuelo 202']);
    expect(texto()).not.toContain('Agregar regreso');
    boton('Cambiar ida: vuelo 101')!.click();
    boton('Cambiar regreso: vuelo 202')!.click();
    expect(salidas).toEqual({ vuelo: 0, ida: 1, regreso: 1, agregar: 0 });
  });

  it('con dos vuelos el modo del flujo 1 da las mismas acciones', async () => {
    await crear({ vuelta: vuelo(202, false), modo: 'SOLO_IDA' });
    expect(botones()).toEqual(['Cambiar ida: vuelo 101', 'Cambiar regreso: vuelo 202']);
  });

  it('con promoción muestra el costo tachado, el porcentaje y el precio final de cada clase', async () => {
    await crear({ ida: vuelo(101, true, 20), vuelta: vuelo(202, false, 20) });
    for (const tarjeta of Array.from(el().querySelectorAll('app-tarjeta-resultado'))) {
      expect(tarjeta.querySelectorAll('s').length).toBe(2);
      expect(texto(tarjeta.querySelector('.promo')!)).toContain('-20 %');
      expect(texto(tarjeta)).toContain('$ 160.000');
      expect(texto(tarjeta)).toContain('$ 320.000');
    }
  });

  it('no muestra totales ni acciones de compra', async () => {
    await crear({ vuelta: vuelo(202, false) });
    expect(texto().toLowerCase()).not.toContain('total');
    expect(texto().toLowerCase()).not.toMatch(/reservar|comprar/);
  });

  it('«Ver detalle» pasa en el estado la URL que muestra el padre (U14)', async () => {
    await crear();
    fixture.componentRef.setInput('volverA', '/vuelos?viaje=SOLO_IDA&ida=101');
    fixture.detectChanges();
    const enlace = fixture.debugElement.query(By.css('a.tarjeta__detalle'));
    expect(enlace.injector.get(RouterLink).state).toEqual({
      volverA: '/vuelos?viaje=SOLO_IDA&ida=101',
    });
  });
});
