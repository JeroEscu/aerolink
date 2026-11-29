import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, RouterLink } from '@angular/router';
import { VueloRecomendado } from '../../core/modelos/recomendacion';
import { TarjetaRecomendacion } from './tarjeta-recomendacion';

function vuelo(parcial: Partial<VueloRecomendado> = {}): VueloRecomendado {
  return {
    codigo: 1058,
    tipo: 'NACIONAL',
    origen: 'Pereira',
    destino: 'Cartagena',
    salida: {
      instante: '2026-12-12T13:15:00.000Z',
      fecha: '12/12/2026',
      hora: '08:15',
      ciudad: 'Pereira',
      zona: 'UTC-5',
    },
    claseDesde: 'ECONOMICA',
    costoDesde: 285000,
    promocion: null,
    precioDesde: 285000,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
    ...parcial,
  };
}

describe('TarjetaRecomendacion', () => {
  let fixture: ComponentFixture<TarjetaRecomendacion>;
  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  function abrir(v: VueloRecomendado, estado?: { volverA: string }, nivel?: 2 | 3) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(TarjetaRecomendacion);
    fixture.componentRef.setInput('vuelo', v);
    fixture.componentRef.setInput('estadoFicha', estado);
    if (nivel) {
      fixture.componentRef.setInput('nivel', nivel);
    }
    fixture.detectChanges();
  }

  it('sin promoción: código, tipo, ruta, salida con zona, «Desde · Económica» y precio sin tachar', () => {
    abrir(vuelo());
    expect(texto()).toContain('Vuelo 1058');
    expect(texto()).toContain('Nacional');
    expect(texto()).toContain('Pereira → Cartagena');
    expect(texto()).toContain('12/12/2026 · 08:15 · Pereira, UTC-5');
    expect(texto()).toContain('Desde · Económica');
    expect(texto()).toContain('$285.000');
    expect(el().querySelector('s')).toBeNull();
    expect(el().querySelector('img')?.getAttribute('src')).toContain('vuelo1.jpg');
  });

  it('con promoción: original tachado, insignia con el porcentaje y precio final', () => {
    abrir(
      vuelo({
        tipo: 'INTERNACIONAL',
        costoDesde: 1250000,
        precioDesde: 1000000,
        promocion: 20,
      }),
    );
    expect(texto()).toContain('Internacional');
    expect(texto()).toContain('Precio con promoción · Económica');
    expect(el().querySelector('s')?.textContent).toContain('$1.250.000');
    expect(el().querySelector('.promo')?.textContent).toContain('-20 %');
    expect(el().querySelector('.visual__final')?.textContent).toContain('$1.000.000');
    expect(texto()).not.toContain('Desde');
  });

  it('claseDesde PRIMERA: «Desde · Primera» (D6)', () => {
    abrir(vuelo({ claseDesde: 'PRIMERA', costoDesde: 900000, precioDesde: 900000 }));
    expect(texto()).toContain('Desde · Primera');
    expect(texto()).not.toContain('Económica');
  });

  it('con promoción y primera: «Precio con promoción · Primera»', () => {
    abrir(
      vuelo({ claseDesde: 'PRIMERA', promocion: 10, costoDesde: 1000000, precioDesde: 900000 }),
    );
    expect(texto()).toContain('Precio con promoción · Primera');
  });

  it('no muestra motivo alguno de la recomendación (RV19)', () => {
    abrir(vuelo());
    expect(texto().toLowerCase()).not.toContain('motivo');
  });

  it('el título de la ruta usa el nivel pedido', () => {
    abrir(vuelo(), undefined, 3);
    expect(el().querySelector('[role="heading"]')?.getAttribute('aria-level')).toBe('3');
  });

  it('«Ver vuelo» es un botón secundario hacia la ficha, con nombre accesible y estado U14', () => {
    abrir(vuelo({ codigo: 1040 }), { volverA: '/recomendaciones' });
    const enlace = fixture.debugElement.query(By.css('a.tarjeta__ver'));
    const a = enlace.nativeElement as HTMLAnchorElement;
    expect(a.getAttribute('href')).toBe('/vuelos/1040');
    expect(a.getAttribute('aria-label')).toBe('Ver vuelo 1040');
    expect(a.classList).toContain('mat-mdc-outlined-button');
    expect(a.querySelector('mat-icon')?.textContent?.trim()).toBe('arrow_forward');
    expect(enlace.injector.get(RouterLink).state).toEqual({ volverA: '/recomendaciones' });
  });
});
