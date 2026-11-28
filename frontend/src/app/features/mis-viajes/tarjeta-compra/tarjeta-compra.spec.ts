import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { CompraLista } from '../../../core/modelos/reserva';
import { compraLista } from '../../../core/reservas/reservas-prueba';
import { TarjetaCompra } from './tarjeta-compra';

@Component({
  imports: [TarjetaCompra],
  template:
    '<app-tarjeta-compra [compra]="compra" (cancelar)="alCancelar()" (pasabordos)="alPasabordos()" />',
})
class Anfitrion {
  compra: CompraLista = compraLista();
  alCancelar = vi.fn();
  alPasabordos = vi.fn();
}

describe('TarjetaCompra (HU19-V2, HU18)', () => {
  function crear(compra: CompraLista) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.compra = compra;
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, texto: (el.textContent ?? '').replace(/\s+/g, ' ') };
  }

  it('cancelable: muestra «Cancelar compra» con su nombre accesible y emite al pulsarlo', () => {
    const { fixture, el, texto } = crear(compraLista({ cancelable: true }));
    const boton = el.querySelector<HTMLButtonElement>('button')!;
    expect(boton.textContent).toContain('Cancelar compra');
    expect(boton.getAttribute('aria-label')).toBe('Cancelar compra R000200');
    expect(texto).not.toContain('No se puede cancelar');
    boton.click();
    expect(fixture.componentInstance.alCancelar).toHaveBeenCalledTimes(1);
  });

  it('no cancelable: sin botón y con el motivo', () => {
    const { el, texto } = crear(compraLista({ cancelable: false }));
    expect(el.querySelector('button')).toBeNull();
    expect(texto).toContain('No se puede cancelar: el vuelo sale en menos de 1 hora.');
  });

  it('ELIGE_SOLUCION: insignia, plazo en hora de Colombia y «Elegir solución» hacia la página; sin «Cancelar compra»', () => {
    const { el, texto } = crear(
      compraLista({
        etiqueta: 'ELIGE_SOLUCION',
        cancelable: false,
        // 14:41 UTC = 09:41 en Colombia
        plazoSolucion: '2026-11-26T14:41:00.000Z',
      }),
    );
    expect(el.querySelector('app-insignia-reserva')?.textContent).toContain('Elige tu solución');
    expect(texto).toContain('Elige antes del 26/11/2026, 09:41');
    expect(texto).not.toContain('Cancelar compra');
    expect(texto).not.toContain('No se puede cancelar');
    expect(el.querySelector('button')).toBeNull();
    const enlace = el.querySelector<HTMLAnchorElement>('a[href$="/solucion"]')!;
    expect(enlace.textContent).toContain('Elegir solución');
    expect(enlace.getAttribute('href')).toBe('/mis-viajes/c1/solucion');
    expect(enlace.getAttribute('aria-label')).toBe('Elegir solución de la compra R000200');
  });

  describe('check-in (HU23-V12)', () => {
    const apertura = {
      instante: 'x',
      fecha: '07/12/2026',
      hora: '19:40',
      ciudad: 'Cali',
      zona: 'UTC-5',
    };

    it('DISPONIBLE: «Check-in online» a /mis-viajes/:id/check-in, junto a «Cancelar compra»', () => {
      const { el } = crear(
        compraLista({
          checkin: { estado: 'DISPONIBLE', apertura: null, conCheckin: false, pasabordos: [] },
        }),
      );
      const enlace = el.querySelector<HTMLAnchorElement>('a[href$="/check-in"]')!;
      expect(enlace.getAttribute('href')).toBe('/mis-viajes/c1/check-in');
      expect(enlace.textContent).toContain('Check-in online');
      expect(enlace.getAttribute('aria-label')).toBe('Check-in online de la compra R000200');
      expect(el.querySelector('button')?.textContent).toContain('Cancelar compra');
    });

    it('NO_HABILITADO: la fecha de apertura en la zona del origen y sin botón de check-in', () => {
      const { el, texto } = crear(
        compraLista({
          checkin: { estado: 'NO_HABILITADO', apertura, conCheckin: false, pasabordos: [] },
        }),
      );
      expect(texto).toContain('El check-in abre el 07/12/2026 a las 19:40 (hora de Cali, UTC-5).');
      expect(el.querySelector('a[href$="/check-in"]')).toBeNull();
    });

    it('COMPLETO: «Descargar pasabordo» emite para abrir el diálogo', () => {
      const { fixture, el } = crear(
        compraLista({
          checkin: {
            estado: 'COMPLETO',
            apertura: null,
            conCheckin: true,
            pasabordos: [{ idTiquete: 't1', nombre: 'Camila', silla: '9A' }],
          },
        }),
      );
      expect(el.querySelector('a[href$="/check-in"]')).toBeNull();
      const boton = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent?.includes('Descargar pasabordo'),
      )!;
      expect(boton.getAttribute('aria-label')).toBe('Descargar pasabordos de la compra R000200');
      boton.click();
      expect(fixture.componentInstance.alPasabordos).toHaveBeenCalledTimes(1);
    });

    it('NO_APLICA: ni botón ni fecha de check-in', () => {
      const { el, texto } = crear(compraLista());
      expect(texto).not.toContain('Check-in');
      expect(el.querySelector('a[href$="/check-in"]')).toBeNull();
    });

    it('ELIGE_SOLUCION: sin botón de check-in aunque el estado diga DISPONIBLE', () => {
      const { el } = crear(
        compraLista({
          etiqueta: 'ELIGE_SOLUCION',
          cancelable: false,
          plazoSolucion: '2026-11-26T14:41:00.000Z',
          checkin: { estado: 'DISPONIBLE', apertura: null, conCheckin: false, pasabordos: [] },
        }),
      );
      expect(el.querySelector('a[href$="/check-in"]')).toBeNull();
    });
  });

  it('PAGADA: sin insignia ni plazo', () => {
    const { el } = crear(compraLista());
    expect(el.querySelector('app-insignia-reserva')).toBeNull();
    expect(el.querySelector('a[href$="/solucion"]')).toBeNull();
  });
});
