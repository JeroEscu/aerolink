import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, RouterLink } from '@angular/router';
import { ResultadoBusqueda } from '../../../core/modelos/busqueda';
import { AccionTarjeta, TarjetaResultado } from './tarjeta-resultado';

const hora = (fecha: string, h: string, ciudad: string, zona = 'UTC-5') => ({
  instante: '2026-11-21T04:45:00.000Z',
  fecha,
  hora: h,
  ciudad,
  zona,
});

function resultado(parcial: Partial<ResultadoBusqueda> = {}): ResultadoBusqueda {
  return {
    codigo: 1005,
    tipo: 'NACIONAL',
    origen: 'Bogotá',
    destino: 'Medellín',
    salida: hora('31/10/2026', '14:20', 'Bogotá'),
    llegada: hora('31/10/2026', '15:10', 'Medellín'),
    duracionMinutos: 90,
    imagenUrl: 'http://localhost:3000/recursos/vuelo-por-defecto.svg',
    promocion: null,
    clases: {
      ECONOMICA: { costo: 185000, precio: 185000, cupos: 61 },
      PRIMERA: { costo: 410000, precio: 410000, cupos: 14 },
    },
    ...parcial,
  };
}

describe('TarjetaResultado', () => {
  let fixture: ComponentFixture<TarjetaResultado>;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ');

  async function crear(datos: ResultadoBusqueda): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(TarjetaResultado);
    fixture.componentRef.setInput('vuelo', datos);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('B2.2: muestra código, tipo, duración, ruta, salida y llegada con su zona, precios y cupos', async () => {
    await crear(resultado());
    const t = texto();
    expect(t).toContain('Vuelo 1005');
    expect(t).toContain('Nacional');
    expect(t).toContain('Duración 1 h 30 min');
    expect(t).toContain('Bogotá → Medellín');
    expect(texto(el().querySelector('.tarjeta__horas > div:first-child')!)).toBe(
      'Sale31/10/2026 · 14:20Bogotá, UTC-5',
    );
    expect(texto(el().querySelector('.tarjeta__horas > div:last-child')!)).toBe(
      'Llega31/10/2026 · 15:10Medellín, UTC-5',
    );
    expect(t).toContain('Económica · 61 cupos');
    expect(t).toContain('$ 185.000');
    expect(t).toContain('Primera clase · 14 cupos');
    expect(t).toContain('$ 410.000');
    expect(el().querySelector('img')?.getAttribute('src')).toContain('vuelo-por-defecto.svg');
  });

  it('B2.2: con promoción muestra el costo tachado, el porcentaje y el precio final por clase', async () => {
    await crear(
      resultado({
        promocion: 15,
        clases: {
          ECONOMICA: { costo: 185000, precio: 157250, cupos: 61 },
          PRIMERA: { costo: 410000, precio: 348500, cupos: 14 },
        },
      }),
    );
    expect(el().querySelectorAll('s').length).toBe(2);
    expect(texto(el().querySelector('s')!)).toContain('$ 185.000');
    expect(el().querySelectorAll('.promo').length).toBe(2);
    expect(texto(el().querySelector('.promo')!)).toContain('-15 %');
    const finales = Array.from(el().querySelectorAll('.clase__precio strong')).map((e) => texto(e));
    expect(finales).toEqual(['$ 157.250', '$ 348.500']);
  });

  it('B2.3: una clase en 0 dice «0 cupos» en Error con icono, conserva su precio y no hay «Agotado»', async () => {
    await crear(
      resultado({
        clases: {
          ECONOMICA: { costo: 265000, precio: 265000, cupos: 2 },
          PRIMERA: { costo: 590000, precio: 590000, cupos: 0 },
        },
      }),
    );
    const primera = el().querySelector('[data-clase="PRIMERA"]')!;
    const cupos = primera.querySelector('.clase__cupos--agotado')!;
    expect(texto(cupos)).toContain('0 cupos');
    expect(cupos.querySelector('mat-icon')).not.toBeNull();
    expect(texto(primera)).toContain('$ 590.000');
    expect(el().querySelector('[data-clase="ECONOMICA"] .clase__cupos--agotado')).toBeNull();
    expect(texto()).not.toContain('Agotado');
  });

  it('«Ver detalle» lleva a la ficha y por defecto no hay más acciones (NINGUNA)', async () => {
    await crear(resultado());
    const detalle = el().querySelector('a.tarjeta__detalle')!;
    expect(detalle.getAttribute('href')).toBe('/vuelos/1005');
    expect(detalle.getAttribute('aria-label')).toBe('Ver detalle del vuelo 1005');
    expect(el().querySelector('button.tarjeta__accion')).toBeNull();
    expect(el().querySelector('button.tarjeta__regreso')).toBeNull();
    expect(texto()).not.toContain('Buscar regreso');
  });

  describe('acciones (014)', () => {
    const casos: [AccionTarjeta, string, string][] = [
      ['ELEGIR_VUELO', 'Elegir vuelo', 'Elegir vuelo: vuelo 1005'],
      ['CAMBIAR_VUELO', 'Cambiar vuelo', 'Cambiar vuelo: vuelo 1005'],
      ['ELEGIR_IDA', 'Elegir ida', 'Elegir ida: vuelo 1005'],
      ['ELEGIR_REGRESO', 'Elegir regreso', 'Elegir regreso: vuelo 1005'],
      ['CAMBIAR_IDA', 'Cambiar ida', 'Cambiar ida: vuelo 1005'],
      ['CAMBIAR_REGRESO', 'Cambiar regreso', 'Cambiar regreso: vuelo 1005'],
    ];

    it.each(casos)(
      '%s: texto, nombre accesible y salida con el código',
      async (accion, texto_, aria) => {
        await crear(resultado());
        fixture.componentRef.setInput('accion', accion);
        fixture.detectChanges();
        const boton = el().querySelector<HTMLButtonElement>('button.tarjeta__accion')!;
        expect(texto(boton).trim()).toBe(texto_);
        expect(boton.getAttribute('aria-label')).toBe(aria);
        expect(el().querySelector('button.tarjeta__regreso')).toBeNull();
        const emitidos: number[] = [];
        fixture.componentInstance.elegir.subscribe((c) => emitidos.push(c));
        boton.click();
        expect(emitidos).toEqual([1005]);
      },
    );

    it('elegir es la acción principal (relleno) y cambiar la secundaria (contorno)', async () => {
      await crear(resultado());
      fixture.componentRef.setInput('accion', 'ELEGIR_VUELO');
      fixture.detectChanges();
      expect(el().querySelector('button.tarjeta__accion')?.className).toContain(
        'mat-mdc-unelevated-button',
      );
      fixture.componentRef.setInput('accion', 'CAMBIAR_VUELO');
      fixture.detectChanges();
      expect(el().querySelector('button.tarjeta__accion')?.className).toContain(
        'mat-mdc-outlined-button',
      );
      fixture.componentRef.setInput('accion', 'ELEGIR_IDA');
      fixture.detectChanges();
      expect(el().querySelector('button.tarjeta__accion')?.className).toContain(
        'mat-mdc-unelevated-button',
      );
      fixture.componentRef.setInput('accion', 'CAMBIAR_IDA');
      fixture.detectChanges();
      expect(el().querySelector('button.tarjeta__accion')?.className).toContain(
        'mat-mdc-outlined-button',
      );
    });

    it('NINGUNA no pinta botón principal y «Ver detalle» está en todas las acciones', async () => {
      await crear(resultado());
      for (const accion of [
        'NINGUNA',
        'ELEGIR_VUELO',
        'CAMBIAR_VUELO',
        'ELEGIR_IDA',
        'ELEGIR_REGRESO',
        'CAMBIAR_IDA',
        'CAMBIAR_REGRESO',
      ] as const) {
        fixture.componentRef.setInput('accion', accion);
        fixture.detectChanges();
        expect(el().querySelector('button.tarjeta__accion') === null).toBe(accion === 'NINGUNA');
        const detalle = el().querySelector('a.tarjeta__detalle')!;
        expect(detalle.getAttribute('aria-label')).toBe('Ver detalle del vuelo 1005');
      }
    });
  });

  describe('acciones extra proyectadas', () => {
    @Component({
      imports: [TarjetaResultado],
      template: `
        <app-tarjeta-resultado [vuelo]="vuelo" accion="CAMBIAR_IDA">
          <button acciones-extra type="button" class="extra">Continuar solo con ida</button>
        </app-tarjeta-resultado>
      `,
    })
    class Anfitrion {
      readonly vuelo = resultado();
    }

    it('lo marcado con acciones-extra va junto a la acción principal y «Ver detalle»', async () => {
      TestBed.configureTestingModule({ providers: [provideRouter([])] });
      const anfitrion = TestBed.createComponent(Anfitrion);
      await anfitrion.whenStable();
      anfitrion.detectChanges();
      const acciones = (anfitrion.nativeElement as HTMLElement).querySelector(
        '.tarjeta__acciones',
      )!;
      expect(acciones.querySelector('button.extra')?.textContent).toBe('Continuar solo con ida');
      expect(acciones.querySelector('button.tarjeta__accion')).not.toBeNull();
      expect(acciones.querySelector('a.tarjeta__detalle')).not.toBeNull();
    });
  });

  it('U14: «Ver detalle» pasa en el estado la URL de la búsqueda (por defecto /vuelos)', async () => {
    await crear(resultado());
    const enlace = () => fixture.debugElement.query(By.css('a.tarjeta__detalle'));
    expect(enlace().injector.get(RouterLink).state).toEqual({ volverA: '/vuelos' });
    fixture.componentRef.setInput('volverA', '/vuelos?orden=PRECIO_ASC&pagina=2');
    fixture.detectChanges();
    expect(enlace().injector.get(RouterLink).state).toEqual({
      volverA: '/vuelos?orden=PRECIO_ASC&pagina=2',
    });
  });

  it('no tiene acciones de compra y usa «1 cupo» en singular', async () => {
    await crear(
      resultado({
        clases: {
          ECONOMICA: { costo: 1, precio: 1, cupos: 1 },
          PRIMERA: { costo: 2, precio: 2, cupos: 5 },
        },
      }),
    );
    expect(texto()).toContain('Económica · 1 cupo');
    expect(texto().toLowerCase()).not.toMatch(/reservar|comprar/);
  });
});
